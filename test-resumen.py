"""Regresión #173. python test-resumen.py [ruta/index.html] [--chromium-local RUTA].

Requiere Playwright y Chromium. Solo sirve HTML local en perfiles efímeros.
"""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

URL = "https://demo.invalid/Iconia/"


def verify(browser, html, width, plan, price):
    context = browser.new_context(
        viewport={"width": width, "height": 812}, is_mobile=width < 600,
        has_touch=width < 600, offline=True, service_workers="block",
    )
    failures = []

    def serve(route):
        if route.request.method == "GET" and route.request.url.split("#")[0] == URL:
            route.fulfill(content_type="text/html; charset=utf-8", body=html)
        else:
            route.abort()

    try:
        context.route("**/*", serve)
        context.set_default_timeout(5000)
        edit, mirror = context.new_page(), context.new_page()
        for page in (edit, mirror):
            page.on("pageerror", lambda _: failures.append("error de JavaScript"))
            page.goto(URL + "#/admin")
            expect(page.locator("#leads select")).to_have_count(0)
        edit.locator('#leadForm [name="business"]').fill("Negocio ficticio 173")
        edit.locator('#leadForm [name="plan"]').select_option(label=plan)
        edit.locator("#leadForm button").click()
        for page in (edit, mirror):
            expect(page.locator("#leads select")).to_have_value("nuevo")
            expect(page.locator("#leads")).to_contain_text(plan + " · SIMULADA")
        for state, total in (("interesado", price), ("descartado", 0)):
            selector = edit.locator("#leads select")
            selector.focus()
            selector.select_option(state)
            expect(edit.locator("#leadStatus")).to_contain_text("Estado guardado localmente")
            if not selector.evaluate("e => e === document.activeElement"):
                failures.append(state + " pierde foco")
            expected = f"{int(total > 0)} interesadas · {total} €/mes de valor hipotético"
            for label, page in (("escritura", edit), ("segunda", mirror), ("recarga", edit)):
                # Partir del importe guardado antes de probar también el descarte.
                if label == "recarga":
                    page.reload()
                expect(page.locator("#leads select")).to_have_value(state)
                expect(page.locator("#count")).to_contain_text("0 cobros")
                try:
                    expect(page.locator("#commercialSummary")).to_contain_text(
                        expected, timeout=1500
                    )
                except AssertionError:
                    failures.append(f"{state} en {label} (esperado {total} €/mes)")
        print(width, plan, ", ".join(failures) or "OK")
        return len(failures)
    finally:
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path, nargs="?", default=Path(__file__).with_name("index.html"))
    parser.add_argument("--chromium-local", type=Path)
    args = parser.parse_args()
    source = args.html.read_text(encoding="utf-8")
    with sync_playwright() as pw:
        path = str(args.chromium_local.resolve()) if args.chromium_local else None
        browser = pw.chromium.launch(executable_path=path)
        try:
            errors = sum(verify(browser, source, width, name, price)
                         for width in (375, 1366)
                         for name, price in (("Básico", 15), ("Profesional", 25), ("Premium", 50)))
        finally:
            browser.close()
    raise SystemExit(1 if errors else 0)
