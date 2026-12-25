"""Headless checks against dist. Nothing external is contacted unless --live is given.

--live checks the real map, terrain, building and address services instead, and
still blocks every counter. Whichever face is in dist is checked.
"""
import argparse
from base64 import b64decode
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://planner.test/'


def keep(errors, error):
    # WebKit reports a request cut off by leaving the page this way. The app
    # catches it; a real script error also shows the #fatal-error banner.
    if 'due to access control checks' not in str(error):
        errors.append(str(error))


def open_page(browser, width, mode, output):
    page = browser.new_page(viewport={'width': width, 'height': 900}, color_scheme=mode)
    # RGB (128, 0, 0) is exactly sea level in Terrarium terrain tiles.
    tile = b64decode(page.evaluate("""() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'rgb(128,0,0)';
        ctx.fillRect(0, 0, 256, 256);
        return canvas.toDataURL().split(',')[1];
    }"""))
    errors = []
    requests = []
    held = []
    page.on('pageerror', lambda error: keep(errors, error))

    def serve(route):
        url = urlparse(route.request.url)
        if url.hostname != 'planner.test':
            # WebKit also routes the map's blob: worker, which has no host.
            requests.append((url.hostname or url.scheme, 0))
            cors = {'Access-Control-Allow-Origin': '*'}
            if url.scheme == 'blob':
                route.continue_()
            elif url.hostname == 's3.amazonaws.com' and width != 390:
                route.fulfill(body=tile, content_type='image/png', headers=cors)
            elif url.hostname == 'nominatim.openstreetmap.org':
                assert 'countrycodes' not in url.query
                if 'Silent' in url.query:
                    held.append(route)  # Not answered: the page has to give up by itself.
                    return
                if 'Twin' in url.query:
                    route.fulfill(json=[
                        {'display_name': 'Twin Square, Sample City', 'lat': '25.7', 'lon': '32.65'},
                        {'display_name': 'Twin Square, Test Town', 'lat': '35.7', 'lon': '-5.8'},
                    ], headers=cors)
                else:
                    route.fulfill(json=[{'display_name': 'Test Square, Test Town', 'lat': '25.7', 'lon': '32.65'}], headers=cors)
            elif url.hostname == 'overpass-api.de':
                route.fulfill(json={'elements': []}, headers=cors)
            else:
                route.abort()
            return
        path = ROOT / 'dist' / url.path.lstrip('/')
        if path.is_dir():
            path /= 'index.html'
        requests.append((path.name, path.stat().st_size))
        route.fulfill(path=path)

    page.route('**/*', serve)
    page.add_init_script("""
      window.shift = 0;
      if (PerformanceObserver.supportedEntryTypes.includes('layout-shift')) {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.shift += entry.value;
        }).observe({type:'layout-shift', buffered:true});
      } else window.shift = null;
    """)
    page.goto(SITE)

    return lambda: check(page, browser, width, mode, output, requests, errors, held)


def in_view(locator):
    # Visibility alone would also pass for an answer far above the screen.
    assert locator.evaluate("""el => {
        const rect = el.getBoundingClientRect();
        // Scrolling lands on whole pixels, while layout can use fractions.
        return rect.height > 0 && Math.round(rect.top) >= 0 && Math.round(rect.bottom) <= innerHeight;
    }"""), locator


def check_choices(page):
    first = page.locator('#search-choices button').first
    first.wait_for()
    in_view(page.locator('#finder-hint'))
    in_view(page.locator('#search-choices'))
    assert first.evaluate('el => document.activeElement === el')


def check_timetable(page):
    page.locator('[data-town="Tarifa"]').click()
    page.locator('#report strong').first.wait_for()
    page.wait_for_function("!document.querySelector('#report .spinner')")
    in_view(page.locator('#report strong').first)
    assert page.evaluate("document.activeElement.id === 'report-title'")

    page.locator('[data-town="Granada"]').click()
    check_choices(page)


def check(page, browser, width, mode, output, requests, errors, held):
    size = sum(n for _, n in requests)
    shift = page.evaluate('window.shift')
    print(browser.browser_type.name, width, mode, size, 'bytes, CLS', shift, flush=True)
    page.screenshot(path=output / f'{width}-{mode}.png')
    page.screenshot(path=output / f'{width}-{mode}-full.png', full_page=True)
    assert size < 1_000_000 and (shift is None or shift < 0.1)
    assert not any('maplibre' in name or n == 0 for name, n in requests), requests
    assert not errors, errors

    def check_width():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        overflow = page.evaluate("""[...document.querySelectorAll('th,td,button:not(.maplibregl-ctrl-compass),.panel')].filter(
          el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el=>[el.className || el.innerText,el.clientWidth,el.scrollWidth])""")
        assert not overflow, overflow
        assert page.evaluate("""[...document.querySelectorAll('.maplibregl-ctrl-compass')].every(el => {
          const rect = el.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth;
        })""")

    check_width()
    if page.locator('#sort').count():  # Only the working draft has the sortable table.
        page.select_option('#sort', 'seconds')
        assert page.locator('#route button').first.inner_text() == 'Luxor'
        if not page.locator('option[value=clear]').is_disabled():
            page.select_option('#sort', 'clear')
            clear = page.locator('#route tbody tr').evaluate_all('rows => rows.map(r => Number(r.dataset.clear))')
            assert clear == sorted(clear, reverse=True)
        page.select_option('#sort', 'route')
        assert page.locator('#route button').first.inner_text() == 'Cádiz'
        check_timetable(page)
    assert_rule(page)
    search = page.locator('#place-search')
    report = page.locator('#report')
    finished = "!document.querySelector('#report .spinner')"

    def ask(words):
        search.fill(words)
        search.press('Enter')

    ask('Tarifa')
    page.wait_for_selector('#report strong')
    assert 'Total for about 4 min 41 s from about 10:44:59' in report.inner_text()
    assert 'Times are estimates' in report.inner_text() and 'Never decide by a colander, a clock' in report.inner_text()
    page.wait_for_function(finished)
    assert not any(name == 's3.amazonaws.com' or 'overpass' in name for name, _ in requests)
    assert 'Clear at maximum' not in report.inner_text()
    button = report.get_by_role('button', name='Check your exact spot')
    button.wait_for()
    page.screenshot(path=output / f'{width}-{mode}-town.png', full_page=True)
    check_width()
    button.click()
    page.locator('#finder-hint', has_text='move the pin').wait_for()

    # Move about 200 m north, even when the map service is offline.
    page.evaluate("location.hash = 'lat=36.0161&lng=-5.6044'")
    page.locator('#report .whereami', has_text='36.0161').wait_for()
    page.wait_for_function(finished)
    assert any(name == 's3.amazonaws.com' for name, _ in requests)
    if width == 390:
        # No height tile arrived: that is not a "no".
        assert 'We couldn’t check the hills' in report.inner_text()
        assert 'hidden' not in report.inner_text().lower()
    else:
        page.get_by_text('No buildings mapped', exact=False).first.wait_for()
        assert 'Totality starts' in report.inner_text()
        assert 'Clear at maximum' in report.inner_text()
    page.screenshot(path=output / f'{width}-{mode}-spot.png', full_page=True)
    check_width()

    # An ambiguous name asks, and the old answer is gone while it does.
    # Returning from the map scrolls the search box into view. Let that scroll
    # finish before asking, so it is not mistaken for leaving a pending search.
    search.scroll_into_view_if_needed()
    page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    ask('Twin Square')
    check_choices(page)
    ask('Granada')
    check_choices(page)
    choices = page.locator('#search-choices button')
    assert 'Granada, Spain' in choices.all_inner_texts() and 'Granada, Nicaragua' in choices.all_inner_texts()
    assert not page.locator('.layout').is_visible() and '4 min 41 s' not in report.inner_text()
    assert 'lat=' not in page.url
    page.screenshot(path=output / f'{width}-{mode}-which.png', full_page=True)
    check_width()
    choices.filter(has_text='Spain').click()
    page.locator('#report', has_text='99.2%').wait_for()
    assert 'stay on the whole time here' in report.inner_text()

    ask('Tripoli')
    choices.filter(has_text='Libya').click()
    page.locator('#report', has_text='On the edge').wait_for()
    ask('York')
    page.locator('#report', has_text='Partial').wait_for()
    assert 'stay on the whole time here' in report.inner_text()

    # A link whose spot can't be read.
    page.evaluate("location.hash = 'lat=&lng=91'")
    page.locator('#finder-hint', has_text='That link is broken').wait_for()
    assert not page.locator('.layout').is_visible() and 'York' not in report.inner_text()

    # A service that never answers: an honest sentence, and no old answer.
    ask('Silent Street')
    page.locator('#finder-hint', has_text='didn’t answer').wait_for(timeout=15_000)
    assert not page.locator('.layout').is_visible() and 'York' not in report.inner_text()
    assert len(held) == 1
    held.pop().abort()

    ask('Test Square')
    page.locator('#report .whereami', has_text='Test Square').wait_for()
    page.locator('#report', has_text='Total for about 6 min').wait_for()
    # The address a search returns must not travel in the link.
    assert 'lat=25.70000' in page.url and 'Test' not in page.url and 'at=' not in page.url.replace('lat=', ''), page.url
    assert page.locator('#search-privacy').is_visible() and page.locator('#share-privacy').is_visible()
    # A name in a link is never believed.
    page.evaluate("location.hash = 'lat=25.6872&lng=32.6396&at=London<img src=x onerror=alert(1)>'")
    page.locator('#report .whereami', has_text='Luxor').wait_for()
    assert 'London' not in report.inner_text() and page.locator('img[src=x]').count() == 0
    for spot, words in [
        ('24.27&lng=32.867', ['On the edge of the path', 'NASA']),
        ('35.88708&lng=-5.31547', ['10:45:', 'CEST']),
        ('35.8715&lng=-5.3435', ['CEST', 'Clocks change at a border', '08:45']),
        ('1.284&lng=103.851', ['covered at about sunset, 19:16']),
    ]:
        page.evaluate("hash => { location.hash = hash }", 'lat=' + spot)
        for word in words:
            page.locator('#report', has_text=word).wait_for()
        assert '19:37' not in report.inner_text() and 'Total for about 1 min' not in report.inner_text()
        page.wait_for_function(finished)
        if spot.startswith('1.284'):
            page.screenshot(path=output / f'{width}-{mode}-sunset.png', full_page=True)
            if width != 390:
                page.locator('#report', has_text='Most covered at sunset').wait_for()
        if spot.startswith('35.8715'):
            page.screenshot(path=output / f'{width}-{mode}-border.png', full_page=True)
        check_width()
    if width != 390:
        # Outside NASA's limit, with the maximum hidden: never full cover.
        page.evaluate("location.hash = 'lat=34.373&lng=3.812'")
        page.locator('#report', has_text='Totality may start').wait_for()
        for slider, metres in [('#nf-height', '5'), ('#nf-distance', '3')]:
            page.locator(slider).fill(metres)
        page.locator('#report', has_text='up to >99.9% covered').wait_for()
        assert '100' not in report.inner_text() and '>99.9%' in page.locator('#time-label').inner_text()
        page.screenshot(path=output / f'{width}-{mode}-edge.png', full_page=True)
    page.goto(SITE + '2026/')
    assert 'This eclipse is over' in page.locator('body').inner_text()
    # The header may link to the 2027 planner, but must not call 2027 the day of this page.
    header = page.locator('header').first
    assert '12 August 2026' in header.inner_text()
    days = header.evaluate("""el => {
        const copy = el.cloneNode(true);
        copy.querySelectorAll('a').forEach(link => link.remove());
        return copy.textContent;
    }""")
    assert '2 August 2027' not in days, days
    page.screenshot(path=output / f'{width}-{mode}-2026.png')
    ask('London')
    choices.first.or_(page.locator('#report', has_text='91.')).first.wait_for()
    page.locator('#report', has_text='91.').wait_for()
    page.goto(SITE + '#lat=51.5074&lng=-0.1278')
    page.wait_for_selector('#report strong')
    assert '10:00' in report.inner_text() and '41.8%' in report.inner_text()
    assert not errors, errors
    assert page.locator('#fatal-error').count() == 0
    page.close()


def assert_rule(page):
    """The eye rule is on the page, can be read, and leads to NASA."""
    rule = page.locator('.eyes').first
    assert rule.is_visible() and 'lasses stay on' in rule.inner_text(), rule.inner_text()
    assert 'Never decide by a colander, a clock or this page' in rule.inner_text()
    assert rule.locator('a[href^="https://science.nasa.gov/"]').count() == 1


def the_rule_stays(browser, output):
    """During the eclipse, a year after the last reading, and with scripts off."""
    for name, scripts, day in [('on the day', True, datetime(2027, 8, 2, 8, 46)), ('years on', True, datetime(2031, 1, 1)),
                               ('no scripts', False, None)]:
        context = browser.new_context(viewport={'width': 390, 'height': 844}, java_script_enabled=scripts)
        page = context.new_page()
        page.route('**/*', lambda route: route.fulfill(path=ROOT / 'dist' / (urlparse(route.request.url).path.lstrip('/') or 'index.html'))
                   if urlparse(route.request.url).hostname == 'planner.test' else route.abort())
        if day:
            page.clock.set_fixed_time(day)
        for place in ['', 'places/tarifa.html', 'places/sana-a.html', 'places/london.html']:
            page.goto(SITE + place)
            assert_rule(page)
            text = page.locator('body').inner_text().lower()
            for wrong in ['look up now', 'look now', 'safe to look', 'take them off now', 'take your glasses off']:
                assert wrong not in text.replace('no moment of this eclipse is safe to look at without them', ''), (name, place, wrong)
            if name != 'no scripts':
                # Old travel words have gone, and say so.
                assert 'advises against' not in text, (name, place)
        page.screenshot(path=output / f'rule-{name.replace(" ", "-")}.png', full_page=True)
        context.close()
        print(browser.browser_type.name, 'the rule stays:', name, flush=True)


def live(browser, width, output):
    page = browser.new_page(viewport={'width': width, 'height': 900})
    hosts, failed, errors = {}, [], []
    page.on('pageerror', lambda error: keep(errors, error))
    page.on('response', lambda r: hosts.setdefault(urlparse(r.url).hostname, set()).add(r.status))
    page.on('requestfailed', lambda r: failed.append((urlparse(r.url).hostname, r.failure)))

    def serve(route):
        url = urlparse(route.request.url)
        if url.hostname == 'planner.test':
            path = ROOT / 'dist' / url.path.lstrip('/')
            route.fulfill(path=path / 'index.html' if path.is_dir() else path)
        elif 'posthog' in (url.hostname or '') or url.path == '/a.js':
            route.abort()
        else:
            route.continue_()

    page.route('**/*', serve)
    page.goto(SITE)
    search = page.locator('#place-search')
    search.fill('Plaza de Santa María, Tarifa')
    search.press('Enter')
    note = page.locator('#report .note')
    note.wait_for(timeout=30_000)
    page.wait_for_function("!/Still checking/.test(document.querySelector('#report .note')?.textContent ?? 'Still checking')",
                           timeout=60_000)
    page.wait_for_timeout(6000)
    report = page.locator('#report').inner_text()
    print(browser.browser_type.name, width, 'live', {h: sorted(s) for h, s in hosts.items()}, 'failed:', failed, flush=True)
    print(report, flush=True)
    page.screenshot(path=output / f'{width}-live.png', full_page=True)
    page.locator('.layout').screenshot(path=output / f'{width}-live-spot.png')
    assert 'Total for about 4 min' in report and '10:4' in report and 'CEST' in report
    assert 200 in hosts['tiles.openfreemap.org'] and 200 in hosts['s3.amazonaws.com']
    assert page.locator('#map canvas').count() == 1
    assert not errors, errors
    assert page.locator('#fatal-error').count() == 0
    page.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--engine', choices=['chromium', 'webkit'], required=True)
    parser.add_argument('--single-process', action='store_true')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--share', action='store_true')
    parser.add_argument('--live', action='store_true')
    options = parser.parse_args()
    options.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        args = ['--single-process', '--no-zygote', '--disable-gpu'] if options.single_process else []
        if options.share:
            browser = getattr(pw, options.engine).launch(headless=True, args=args)
            page = browser.new_page(viewport={'width': 1200, 'height': 630})
            page.goto((ROOT / 'og.html').as_uri())
            built = (ROOT / 'dist/index.html').read_text()
            figure = built[built.index('<figure class="path-map">'):built.index('</figure>')]
            page.evaluate("html => document.querySelector('#map-slot').innerHTML = html", figure)
            page.evaluate('document.fonts.ready')
            page.screenshot(path=ROOT / 'site/faces/plain/public/eclipse-2027.png')
            browser.close()
        elif options.live:
            browser = getattr(pw, options.engine).launch(headless=True, args=args)
            for width in (390, 1440):
                live(browser, width, options.output)
            browser.close()
        else:
            # One browser and one nine-second wait for all sizes.
            browser = getattr(pw, options.engine).launch(headless=True, args=args)
            checks = [open_page(browser, width, mode, options.output) for width, mode in
                      [(390, 'light'), (390, 'dark'), (320, 'dark'), (1440, 'light'), (1440, 'dark')]]
            browser.contexts[0].pages[0].wait_for_timeout(9000)
            for finish in checks:
                finish()
            the_rule_stays(browser, options.output)
            browser.close()


if __name__ == '__main__':
    main()
