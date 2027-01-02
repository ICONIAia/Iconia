"""Prueba local de Cliente con Playwright. Uso: python test-config.py [ruta-a-Chromium]."""
import sys
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

URL = "https://cliente.invalid/Iconia/"
HTML = Path(__file__).with_name("index.html").read_bytes()
FIELDS = {"name": "Taller ficticio", "hours": "Martes de 15 a 18",
          "services": "Revisión de ejemplo", "contact": "Solo simulación"}


def check(browser, width, height, zoom):
    errors = []
    with browser.new_context(viewport={"width": width, "height": height},
                             offline=True, service_workers="block") as context:
        def serve(route):
            request = route.request
            if request.url.split("#")[0] == URL and request.method == "GET":
                route.fulfill(content_type="text/html; charset=utf-8", body=HTML)
            elif request.method == "GET" and request.url == URL + "movil/icon-192.png":
                route.fulfill(path=Path(__file__).parent / "movil/icon-192.png")
            else:
                errors.append("Solicitud inesperada")
                route.abort()

        context.route("**/*", serve)
        page = context.new_page()
        page.on("pageerror", lambda _: errors.append("Error de JavaScript"))
        page.set_default_timeout(4000)
        page.goto(URL + "#/client")
        page.evaluate("z => document.documentElement.style.zoom = z", zoom)
        find = page.locator
        def confirm_undo(dialog):
            if dialog.type == "confirm" and dialog.message.startswith(("¿Recuperar «", "¿Descartar las ediciones")):
                dialog.accept()
            else:
                errors.append("Diálogo inesperado")
                dialog.dismiss()

        page.on("dialog", confirm_undo)
        save = find('#config button[type="submit"]')
        fields = {k: find(f'#config [name="{k}"]') for k in FIELDS}
        for key, field in fields.items():
            field.fill(FIELDS[key])
        save.click()
        expect(find("#configStatus")).to_contain_text("Configuración guardada")
        page.reload()
        page.evaluate("z => document.documentElement.style.zoom = z", zoom)
        for key, field in fields.items():
            expect(field).to_have_value(FIELDS[key])
            other = fields["hours" if key == "name" else "name"]
            draft = "Lunes de 9 a 12" if key == "name" else "Otro taller ficticio"
            other.fill(draft)
            for value, warning in [("", "Campo obligatorio"), (" \u200b ", "invisibles")]:
                field.fill(value)
                expect(field).to_have_attribute("aria-invalid", "true")
                expect(field).to_have_accessible_description(
                    find("#count-" + key).inner_text())
                expect(find("#count-" + key)).to_contain_text(warning)
                save.click()
                expect(field).to_be_focused()
                find("#fixConfig").click()
                expect(field).to_be_focused()
                if not field.evaluate("e => e.selectionEnd-e.selectionStart === e.value.length"):
                    raise AssertionError(f"Selección incorrecta en {key}")
                if not find("#config").evaluate("""form => {
                    const controls = form.querySelectorAll('input,textarea,button,small');
                    return [...controls].every(el => {
                        const r = el.getBoundingClientRect();
                        return !r.width || (r.left >= 0 && r.right <= innerWidth + 1 &&
                            (!el.matches('button') || r.height >= 44));
                    });
                }"""):
                    raise AssertionError(f"Revisar controles con {key} a {width}px y zoom {zoom}")
            find("#undo-" + key).click()
            expect(field).to_have_value(FIELDS[key])
            expect(field).to_have_attribute("aria-invalid", "false")
            expect(other).to_have_value(draft)
            find("#undoConfig").click()
        page.reload()
        for key, field in fields.items():
            expect(field).to_have_value(FIELDS[key])
        if errors:
            raise AssertionError(errors)
        print(f"Cliente correcto a {width} × {height}, zoom CSS {zoom}")


if __name__ == "__main__":
    with sync_playwright() as pw:
        path = str(Path(sys.argv[1]).resolve()) if len(sys.argv) > 1 else None
        with pw.chromium.launch(executable_path=path) as browser:
            for size in [(360, 800, 1), (1280, 800, 1), (1280, 800, 2)]:
                check(browser, *size)
