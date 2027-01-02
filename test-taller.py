"""python test-taller.py [--pages | --estructura | --motor chromium|webkit] [--publicacion]

--copia-lenta comprueba el cambio de plan mientras se copia el borrador anterior.
--resumen-en-vivo comprueba además el resumen comercial antes de recargar (#173).
--sin-red usa Chromium y un servidor temporal en 127.0.0.1 solo para instalar la demo móvil.
--pages contrasta los GET y el HEAD móvil con Pages sin seguir redirecciones.
--publicacion exige esa coincidencia antes de probar la copia local en el navegador.
Los demás modos no consultan Pages. Sin correo. La ejecución completa requiere Playwright para Python
y el motor elegido instalado. Para usar Chromium local, añade --chromium-local RUTA. --estructura valida el recorrido estático sin navegador.
"""
import argparse
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
URL = "https://taller.invalid/Iconia/"
NAME = "Taller ficticio 171"
HOURS = "Martes de 15 a 18"
SLOT = "Martes 16:00"


class Structure(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = Counter()
        self.form = None
        self.controls = Counter()
        self.buttons = {}
        self.hrefs = []
        self.links = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids[attrs["id"]] += 1
        if tag == "form":
            self.form = attrs.get("id")
        if tag in ("input", "textarea", "select", "button") and "disabled" not in attrs:
            form = attrs.get("form", self.form)
            key = attrs.get("name") if form == "config" else attrs.get("id")
            if tag == "button":
                self.buttons[attrs.get("id")] = attrs.get("aria-controls")
                if attrs.get("type", "submit") != "submit":
                    return
                if form == "config":
                    key = "guardar"
            self.controls[form, key] += 1
        if tag == "a":
            self.hrefs.append(attrs.get("href"))
            self.links[attrs.get("id")] = attrs.get("href")

    def handle_endtag(self, tag):
        if tag == "form":
            self.form = None


def check_structure(html, mobile_html):
    dom = Structure()
    dom.feed(html)
    dom.close()
    required = """
        config configStatus trialAgenda reviewTrial previewWorkshop tryBeforeSignup workshopWidget botname question
        chat messages sendChat agendaForm agendaBox localAgendaScope slot bookBtn viewDemoBookings closeWorkshop
        clientBookings adminBookings tarifas beforeSignup plans
        lastDemoVisit lastVisitTime clientLastVisit adminLastVisit trialVisit clientTrialVisit adminTrialVisit
    """
    for key in required.split():
        if dom.ids[key] != 1:
            raise ValueError(f"Se esperaba un único elemento #{key}")
    forms = {
        "config": ("name", "hours", "services", "contact", "guardar"),
        "chat": ("question", "sendChat"),
        "agendaForm": ("slot", "bookBtn"),
    }
    for form, fields in forms.items():
        for key in fields:
            if dom.controls[form, key] != 1:
                raise ValueError(f"Revisar {key} en #{form}")
    for button, target in (
        ("reviewTrial", "client"), ("widgetReview", "client"), ("previewWorkshop", "workshopWidget"), ("tryBeforeSignup", "workshopWidget"),
        ("clientTrialVisit", "clientBookings"), ("adminTrialVisit", "adminBookings"),
        ("clientLastVisit", "clientBookings"), ("adminLastVisit", "adminBookings"),
    ):
        if dom.buttons.get(button) != target:
            raise ValueError(f"Destino incorrecto en #{button}")
    mobile = Structure()
    mobile.feed(mobile_html)
    mobile.close()
    if mobile.ids["sector"] != 1 or mobile.hrefs.count("../#tarifas") != 1:
        raise ValueError("Revisar el selector móvil y el enlace directo a tarifas")
    if dom.hrefs.count("./movil/#/restaurante") != 1:
        raise ValueError("Falta el acceso a la demo de restaurante")
    for key in ("homePlans", "returnToTrial", "viewDemoBookingsPlans", "clientBookingsPlans", "adminBookingsPlans"):
        if dom.ids[key] != 1 or dom.links.get(key) != "#tarifas":
            raise ValueError(f"Enlace interno incorrecto en #{key}")


def check_pages(root):
    """Verificar también los accesos por directorio usados desde el móvil."""
    from concurrent.futures import ThreadPoolExecutor
    from time import monotonic
    from urllib.request import HTTPRedirectHandler, Request, build_opener

    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None

    base = "https://iconiaia.github.io/Iconia/"
    paths = ("", "index.html", "movil/", "movil/index.html", "movil/sw.js",
             "movil/app.webmanifest", "movil/icon-180.png", "movil/icon-192.png",
             "movil/icon-512.png")

    def mobile_entry():
        # El móvil comprueba la portada antes de salir de la demo hacia tarifas.
        request = Request(base, method="HEAD", headers={"Cache-Control": "no-cache"})
        try:
            start = monotonic()
            with build_opener(NoRedirect()).open(request, timeout=5) as response:
                if monotonic() - start >= 5:
                    return "fuera del plazo móvil de 5 s"
                if not 200 <= response.status < 300:
                    return f"HTTP {response.status}"
                if "text/html" not in response.headers.get("content-type", ""):
                    return "la portada no indica text/html"
        except OSError as error:
            return f"sin verificar ({getattr(error, 'code', type(error).__name__)})"
        return "OK"

    def compare(path):
        local = root / path
        if not path or path.endswith("/"):
            local = local / "index.html"
        try:
            expected = local.read_bytes()
            url = base + path
            with build_opener(NoRedirect()).open(url, timeout=15) as result:
                if result.status != 200:
                    return f"HTTP {result.status}"
                if not expected or result.read(len(expected) + 1) != expected:
                    return "contenido distinto o vacío"
        except OSError as error:
            return f"sin verificar ({getattr(error, 'code', type(error).__name__)})"
        return "OK"

    entry = mobile_entry()
    print(f"HEAD /Iconia/  {entry}")
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(compare, paths))
    for path, result in zip(paths, results):
        print(f"/Iconia/{path}  {result}")
    if entry != "OK" or any(result != "OK" for result in results):
        raise SystemExit("Pages no coincide con la copia local o faltan recursos por verificar.")


def check_offline(browser):
    """Probar la instalación real sin servir la raíz del repositorio."""
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from threading import Thread
    from playwright.sync_api import expect

    base = "/Iconia/movil/"
    assets = {"index.html": "text/html; charset=utf-8", "sw.js": "text/javascript",
              "app.webmanifest": "application/manifest+json",
              **{f"icon-{size}.png": "image/png" for size in (180, 192, 512)}}
    files = {base + name: (mime, (ROOT / "movil" / name).read_bytes())
             for name, mime in assets.items()}
    files[base] = files[base + "index.html"]

    class Mobile(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path not in files:
                self.send_error(404)
                return
            mime, data = files[self.path]
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    context = browser.new_context(viewport={"width": 375, "height": 812},
                                  is_mobile=True, has_touch=True)
    try:
        page = context.new_page()
        page.set_default_timeout(10000)
        with ThreadingHTTPServer(("127.0.0.1", 0), Mobile) as server:
            url = f"http://127.0.0.1:{server.server_port}{base}"
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                page.goto(url + "#/restaurante")
                page.wait_for_function("() => !!navigator.serviceWorker.controller")
                page.locator("#install").click()
                expect(page.locator("#offline")).to_contain_text("disponible sin conexión")
            finally:
                server.shutdown()
                thread.join()
        page.close()
        context.set_offline(True)
        for path in ("", "index.html"):
            page = context.new_page()
            response = page.goto(url + path + "#/restaurante", timeout=10000)
            if not response or not response.ok or not response.from_service_worker:
                raise AssertionError("El service worker no recuperó la demo móvil")
            expect(page.locator("#sector")).to_have_value("2")
            expect(page.locator("#chat")).to_contain_text("Negocio ficticio")
            page.locator("#install").click()
            expect(page.locator("#offline")).to_contain_text("disponible sin conexión")
            page.locator('dialog a[href="../"]').click()
            expect(page.locator("dialog .networkNotice")).to_contain_text("Sin conexión")
            page.locator("#close").click()
            page.locator('a[href="../#tarifas"]').click()
            expect(page.locator("#chat .networkNotice")).to_contain_text("Sin conexión")
            expect(page).to_have_url(url + path + "#/restaurante")
            page.close()
        print("Demo móvil recuperada sin servidor por directorio e index.html")
    finally:
        context.close()


def run(browser, width, height, html, mobile_html, live_summary=False, slow_copy=False):
    from playwright.sync_api import expect

    # Solo en el HTML servido en memoria. Si cambia la salida, detenerse antes de pulsar.
    navigation = "window.location.href=link;"
    if html.count(navigation) != 1:
        raise AssertionError("Revisar el simulador de correo antes de elegir plan")
    html = html.replace(navigation, "window.demoMail = link;")
    mobile = width < 600
    context = browser.new_context(
        viewport={"width": width, "height": height}, is_mobile=mobile,
        has_touch=mobile, service_workers="block", offline=True,
    )
    errors = []

    separate = None
    unavailable = True

    def serve(route):
        if route.request.method == "HEAD" and route.request.url == URL:
            if route.request.headers.get("referer"):
                errors.append("La comprobación incluyó la página de origen")
            route.fulfill(status=503 if unavailable else 200, content_type="text/html")
            return
        request = route.request
        if request.method == "GET" and request.url.split("#")[0] == URL:
            route.fulfill(content_type="text/html; charset=utf-8", body=html)
        elif request.method == "GET" and request.url.split("#")[0] == URL + "movil/":
            route.fulfill(content_type="text/html; charset=utf-8",
                          body=mobile_html)
        elif request.method == "GET" and request.url in (
            URL + "movil/icon-192.png", URL + "movil/icon-180.png",
            URL + "movil/icon-512.png", URL + "movil/app.webmanifest"
        ):
            asset = ROOT / "movil" / request.url.split("/")[-1]
            mime = "image/png" if asset.suffix == ".png" else "application/manifest+json"
            route.fulfill(content_type=mime, body=asset.read_bytes())
        else:
            errors.append("Petición no prevista")
            route.abort()

    try:
        context.route("**/*", serve)
        page = context.new_page()
        page.on("pageerror", lambda _: errors.append("Error de JavaScript"))
        page.set_default_timeout(5000)
        find = page.locator

        def check_width(selector):
            box = find(selector)
            expect(box).to_be_visible()
            if box.evaluate("e => e.scrollWidth > e.clientWidth + 1"):
                raise AssertionError(f"Desbordamiento en {selector} a {width}px")
            if page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"):
                raise AssertionError(f"Página demasiado ancha a {width}px")

        page.goto(URL)
        home_plans = find(".hero #homePlans")
        check_width(".hero .actions")
        check_width("#homePlans")
        expect(home_plans).to_contain_text("15 €/mes")
        home_plans.click()
        expect(page).to_have_url(URL + "#tarifas")
        expect(find("#tarifas")).to_be_focused()
        expect(find("#plans .card")).to_have_count(3)
        expect(find("#contactPlan")).to_be_hidden()
        expect(find("#tarifas")).to_contain_text("cuando el servicio esté operativo")
        if page.evaluate("Boolean(window.demoMail)"):
            raise AssertionError("Consultar planes no debe abrir el correo")

        page.goto(URL + "movil/#/restaurante")
        expect(find("#sector")).to_have_value("2")
        plans_link = find('a[href="../#tarifas"]')
        find("footer input").fill("Consulta ficticia")
        await_notice = find("#chat .networkNotice")
        plans_link.click()
        expect(await_notice).to_contain_text("Sin conexión")
        expect(find("footer input")).to_have_value("Consulta ficticia")
        # Las solicitudes siguen interceptadas por serve, sin salir a Internet.
        context.set_offline(False)
        expect(await_notice).to_contain_text("Vuelve a pulsar")
        expect(page).to_have_url(URL + "movil/#/restaurante")
        plans_link.click()
        expect(await_notice).to_contain_text("No se pudo acceder")
        expect(page).to_have_url(URL + "movil/#/restaurante")
        expect(find("footer input")).to_have_value("Consulta ficticia")
        find("#install").click()
        find('dialog a[href="../"]').click()
        expect(find("dialog .networkNotice")).to_contain_text("No se pudo acceder")
        find("#close").click()
        expect(find("footer input")).to_have_value("Consulta ficticia")
        unavailable = False
        # Retener la respuesta hasta que el usuario haya retomado la demo.
        delayed = []
        page.route(URL, lambda route: delayed.append(route), times=1)
        with page.expect_request(lambda request: request.method == "HEAD"):
            plans_link.click()
        expect(await_notice).to_contain_text("Comprobando")
        find("#tips").get_by_role("button", name="Horario", exact=True).click()
        expect(find("#log")).to_contain_text("Horario")
        expect(find("footer input")).to_have_value("Consulta ficticia")
        delayed.pop().fulfill(status=200, content_type="text/html")
        expect(await_notice).to_contain_text("Sigues en la demo", timeout=2500)
        expect(page).to_have_url(URL + "movil/#/restaurante")
        expect(find("footer input")).to_have_value("Consulta ficticia")
        # No incluir el borrador en la confirmación ni salir al cancelar.
        decisions = []
        def check_exit(dialog):
            if (dialog.type != "confirm" or "sin enviar" not in dialog.message
                    or "Consulta ficticia" in dialog.message):
                errors.append("Confirmación de salida incorrecta")
                dialog.dismiss()
                return
            decisions.append(dialog.message)
            if len(decisions) == 3:
                dialog.accept()
            else:
                dialog.dismiss()

        page.on("dialog", check_exit)
        plans_link.click()
        expect(await_notice).to_contain_text("borrador")
        expect(find("footer input")).to_be_focused()
        find("#install").click()
        find('dialog a[href="../"]').click()
        expect(find("dialog .networkNotice")).to_contain_text("borrador")
        find("#close").click()
        expect(page).to_have_url(URL + "movil/#/restaurante")
        expect(find("footer input")).to_have_value("Consulta ficticia")
        expect(find("#log")).to_contain_text("Horario")
        plans_link.click()
        expect(page).to_have_url(URL + "#tarifas/restaurante")
        page.remove_listener("dialog", check_exit)
        if len(decisions) != 3:
            raise AssertionError("Falta confirmar la salida con borrador")
        check_width("#beforeSignup")
        back = find("#sectorReturn a")
        expect(back).to_have_attribute("href", "./movil/#/restaurante")
        expect(home_plans).to_have_attribute("href", "#tarifas/restaurante")
        home_plans.press("Enter")
        expect(find("#tarifas")).to_be_focused()
        expect(find("#contactPlan")).to_be_hidden()
        back.click()
        expect(page).to_have_url(URL + "movil/#/restaurante")
        expect(find("#sector")).to_have_value("2")
        expect(find("footer input")).to_have_value("")
        find("#sector").select_option("1")
        plans_link.click()
        expect(page).to_have_url(URL + "#tarifas/peluqueria")
        expect(back).to_have_attribute("href", "./movil/#/peluqueria")
        find("#reviewTrial").click()
        expect(find('#config [name="hours"]')).to_be_focused()
        find("#returnToTrial").click()
        expect(page).to_have_url(URL + "#tarifas/peluqueria")
        expect(back).to_have_attribute("href", "./movil/#/peluqueria")
        expect(find("#contactPlan")).to_be_hidden()
        page.goto(URL + "#tarifas/restaurante/extra")
        expect(back).to_have_count(0)
        page.goto(URL + "#tarifas")
        expect(back).to_have_count(0)
        context.set_offline(True)
        check_width("#beforeSignup")
        expect(find("#contactPlan")).to_be_hidden()
        for goal, hint in (("questions", "desconoce un precio"), ("handoff", "equipo correcto"),
                           ("visits", "solicitud es simulada")):
            find("#trialGoal").select_option(goal)
            expect(find("#trialGuide")).to_contain_text(hint)
            if goal == "handoff":
                expect(find("#trialGuide")).to_contain_text("No deriva la conversación")
                find("#tryBeforeSignup").click()
                check_width("#widgetGuide")
                expect(find("#widgetGuide")).to_contain_text("correo de IconIA")
                find("#question").fill("Hablar con una persona")
                find("#sendChat").click()
                card = find("#messages .humanContact")
                check_width("#messages .humanContact")
                expect(card).to_contain_text("El chat no se envía automáticamente")
                if not card.locator("a").evaluate("""a => {
                    const url = new URL(a.href);
                    return url.protocol === 'mailto:' && !url.hash &&
                        url.search === '?subject=Consulta%20sobre%20IconIA';
                }"""):
                    raise AssertionError("Revisar el enlace de contacto de la demo")
                find("#closeWorkshop").click()
            check_width("#beforeSignup")
            expect(find("#contactPlan")).to_be_hidden()
            expect(page).to_have_url(URL + "#tarifas")
        expect(find("#trialVisit")).to_be_hidden()
        find("#tryBeforeSignup").click()
        check_width("#workshopWidget")
        expect(find("#workshopWidget #botname")).to_have_text("Taller Demo")
        find("#closeWorkshop").click()
        expect(find("#tryBeforeSignup")).to_be_focused()
        expect(find("#contactPlan")).to_be_hidden()
        expect(page).to_have_url(URL + "#tarifas")
        expect(find("#trialHistory")).to_be_hidden()
        expect(find("#trialAgenda")).to_contain_text("Hay huecos para simular")
        find("#reviewTrial").click()
        expect(find('#config [name="hours"]')).to_be_focused()
        check_width("#config")
        for key, value in {"name": NAME, "hours": HOURS, "services": "Revisión",
                           "contact": "Solo demostración"}.items():
            find(f'#config [name="{key}"]').fill(value)
        find('#config button[type="submit"]').click()
        expect(find("#configStatus")).to_contain_text("Configuración guardada")
        find("#returnToTrial").click()
        expect(page).to_have_url(URL + "#tarifas")
        expect(find("#tarifas")).to_be_focused()
        expect(find("#contactPlan")).to_be_hidden()
        find("#tryBeforeSignup").click()
        check_width("#workshopWidget")
        expect(find("#workshopWidget #botname")).to_have_text(NAME)
        expect(find("#workshopWidget").get_by_text("El taller empieza con respuestas programadas")).to_be_visible()
        expect(find("#aiStatus")).to_contain_text("Modo programado")
        for message in ("Horario", "Quiero cita", "No sé"):
            find("#question").fill(message)
            find("#sendChat").click()
            expect(find("#sendChat")).to_be_enabled()
            if message == "Horario":
                expect(find("#messages")).to_contain_text(HOURS)
        expect(find("#agendaBox")).to_be_visible()
        expect(find("#widgetGuide")).to_contain_text("Elige una hora")
        expect(find("#slot option")).to_have_count(2)
        find("#slot").select_option(value=SLOT)
        check_width("#workshopWidget")
        # Una segunda pestaña cambia solo el nombre antes de confirmar la hora.
        other = context.new_page()
        try:
            other.set_default_timeout(5000)
            other.on("pageerror", lambda _: errors.append("Error de JavaScript en Cliente"))
            other.goto(URL + "#/client")
            name = other.locator('#config [name="name"]')
            expect(name).to_have_value(NAME)
            name.fill("Taller ficticio renombrado")
            other.locator('#config button[type="submit"]').click()
            expect(find("#botname")).to_have_text("Taller ficticio renombrado")
            expect(find("#slot")).to_have_value("")
            expect(find("#bookBtn")).to_be_disabled()
            expect(find("#agendaStatus")).to_contain_text("nombre del taller")
            check_width("#workshopWidget")
        finally:
            other.close()
        find("#slot").select_option(value=SLOT)
        expect(find("#localAgendaScope")).to_be_visible()
        expect(find("#localAgendaScope")).to_contain_text("otro navegador")
        expect(find("#bookBtn")).to_have_attribute("aria-describedby", "localAgendaScope")
        # Dos pestañas del mismo perfil eligen el último hueco antes de guardar.
        waiting = context.new_page()
        waiting.set_default_timeout(5000)
        waiting.on("pageerror", lambda _: errors.append("Error en la segunda agenda"))
        waiting.goto(URL + "#tarifas")
        second = waiting.locator
        second("#tryBeforeSignup").click()
        for message in ("Quiero cita", "No sé"):
            second("#question").fill(message)
            second("#sendChat").click()
            expect(second("#sendChat")).to_be_enabled()
        second("#slot").select_option(value=SLOT)
        expect(second("#bookBtn")).to_be_enabled()
        expect(find("#slot")).to_have_value(SLOT)
        find("#bookBtn").click()
        expect(second("#slot")).to_be_disabled()
        expect(second("#slot")).to_have_value("")
        expect(second("#bookBtn")).to_be_disabled()
        expect(second("#agendaStatus")).to_contain_text("No quedan huecos")
        expect(second("#messages")).not_to_contain_text("Solicitud SIMULADA guardada")
        expect(find("#messages")).to_contain_text("Solicitud SIMULADA guardada para " + SLOT)
        for panel in ("client", "admin"):
            if panel == "admin":
                find('nav [aria-controls="home"]').click()
                find("#previewWorkshop").click()
            check_width("#lastDemoVisit")
            expect(find("#lastVisitTime")).to_contain_text(SLOT)
            find("#" + panel + "LastVisit").click()
            expect(find("#workshopWidget")).to_be_hidden()
            expect(find("#" + panel + "Bookings .record strong")).to_be_focused()
            check_width("#" + panel + "Bookings")
            expect(find("#" + panel + "Bookings .record")).to_have_count(1)
            expect(find("#" + panel + "Bookings .record")).to_contain_text(SLOT + " · SIMULADA")
        # Una cita no crea una oportunidad ni un cobro. Solo datos del perfil aislado.
        check_width("#leadForm")
        expect(find("#leads select")).to_have_count(0)
        expect(find("#count")).to_contain_text("0 cobros")
        business = find('#leadForm [name="business"]')
        business.fill("Negocio ficticio 171")
        find('#leadForm [name="plan"]').select_option("Profesional")
        find("#leadForm button").click()
        expect(find("#leadStatus")).to_contain_text("guardada localmente")
        business.fill("  NEGOCIO   ficticio 171  ")
        find("#leadForm button").click()
        expect(find("#leadStatus")).to_contain_text("duplicada")
        expect(find("#leads select")).to_have_count(1)
        expect(find("#leads")).to_contain_text("Profesional · SIMULADA")
        find("#leads select").select_option("interesado")
        expect(find("#leadStatus")).to_contain_text("Estado guardado localmente")
        summary = find("#commercialSummary")
        potential = "25 €/mes de valor hipotético (no ingresos ni cobros)"
        if live_summary:  # Reproducción estricta de #173 antes de recargar.
            expect(summary).to_contain_text(potential)
        check_width("#leads")
        # Otro perfil empieza sin la configuración ni la cita de este navegador.
        separate = browser.new_context(offline=True, service_workers="block",
                                       viewport={"width": width, "height": height},
                                       is_mobile=mobile, has_touch=mobile)
        separate.route("**/*", serve)
        fresh = separate.new_page()
        fresh.on("pageerror", lambda _: errors.append("Error de JavaScript en otro perfil"))
        fresh.goto(URL + "#/client")
        expect(fresh.locator('#config [name="name"]')).to_have_value("Taller Demo")
        expect(fresh.locator("#clientBookings .record")).to_have_count(0)
        # Dos horarios del mismo taller, en orden inverso y con solapamiento.
        mixed = "Martes de 15 a 18 / Lunes de 9 a 10 / Martes de 16 a 17"
        hours_field = fresh.locator('#config [name="hours"]')
        hours_field.fill(mixed + " / error")
        expect(fresh.locator("#schedulePreview")).to_contain_text("Sin disponibilidad")
        # Una errata tampoco debe desactivar la agenda vacía sin confirmación.
        notices = []
        def reject_invalid(dialog):
            notices.append((dialog.type, dialog.message))
            dialog.dismiss()
        fresh.once("dialog", reject_invalid)
        fresh.locator('#config button[type="submit"]').click()
        if len(notices) != 1 or notices[0][0] != "confirm" or "bloque 4" not in notices[0][1]:
            raise AssertionError("Falta el aviso de horario no reconocido")
        expect(hours_field).to_be_focused()
        expect(hours_field).to_have_value(mixed + " / error")
        if not hours_field.evaluate("f => f.value.slice(f.selectionStart, f.selectionEnd).trim() === 'error'"):
            raise AssertionError("Debe quedar seleccionado solo el bloque incorrecto")
        expect(fresh.locator("#configStatus")).to_contain_text("Sin guardar")
        if fresh.evaluate("localStorage.getItem('iconia_config') !== null"):
            raise AssertionError("Cancelar no debe guardar el horario")
        hours_field.fill(mixed)
        expect(fresh.locator("#schedulePreview")).to_contain_text("Lunes 09:00, Martes 16:00.")
        fresh.locator('#config button[type="submit"]').click()
        fresh.reload()
        expect(hours_field).to_have_value(mixed)
        for panel in ("client", "admin"):
            fresh.goto(URL + "#/" + panel)
            rows = fresh.locator("#" + panel + "BookingsWeek > *")
            expect(rows).to_have_count(2)
            expect(rows.first).to_contain_text("Lunes 09:00")
            expect(rows.last).to_contain_text(SLOT)
        fresh.goto(URL + "#tarifas")
        fresh.locator("#tryBeforeSignup").click()
        expect(fresh.locator("#slot option")).to_have_count(3)
        if fresh.locator("#slot").evaluate("s => Array.from(s.options, o => o.value)") != ["", "Lunes 09:00", SLOT]:
            raise AssertionError("El widget no coincide con los turnos de ambos paneles")
        fresh.locator("#closeWorkshop").click()
        fresh.goto(URL + "#/admin")
        expect(fresh.locator("#leads select")).to_have_count(0)
        expect(fresh.locator("#commercialSummary")).to_contain_text("0 oportunidades")
        fresh.goto(URL + "#tarifas")
        expect(fresh.locator("#trialAgenda")).to_contain_text("Hay huecos para simular")

        # Dos perfiles locales no equivalen a dos cuentas autenticadas (#170).
        # El mismo turno debe poder simularse en un taller distinto.
        fresh.set_default_timeout(5000)
        other_find = fresh.locator
        other_name = "Taller ficticio B"
        other_hours = "Martes de 16 a 17"
        # Una franja válida sin turnos no equivale a una agenda completa.
        fresh.evaluate("""cfg => localStorage.setItem('iconia_config', JSON.stringify(cfg))""",
                       {"name": other_name, "hours": "Domingo de 1 a 2", "services": "Revisión",
                        "contact": "Contacto ficticio"})
        fresh.reload()
        expect(other_find("#trialAgenda")).to_contain_text("no incluye ningún turno simulado")
        expect(other_find("#trialAgenda")).to_contain_text("Lunes 09:00")
        expect(other_find("#trialAgenda")).not_to_contain_text("ocupados")
        # Configuración antigua del perfil aislado con un campo sin texto visible.
        fresh.evaluate("""cfg => localStorage.setItem('iconia_config', JSON.stringify(cfg))""",
                       {"name": "Taller anterior", "hours": HOURS, "services": "Revisión",
                        "contact": "\u200b\u2800"})
        fresh.reload()
        expect(other_find("#trialAgenda")).to_contain_text("Faltan datos")
        expect(other_find("#trialAgenda")).not_to_contain_text("sin cancelar citas")
        other_find("#trialGoal").select_option("visits")
        other_find("#tryBeforeSignup").click()
        expect(other_find("#slot")).to_be_disabled()
        expect(other_find("#bookBtn")).to_be_disabled()
        other_find("#question").fill("Mensaje ficticio pendiente")
        other_find("#widgetReview").click()
        expect(other_find("#workshopWidget")).to_be_hidden()
        expect(fresh).to_have_url(URL + "#/client")
        contact = other_find('#config [name="contact"]')
        expect(contact).to_be_focused()
        expect(contact).to_have_value("\u200b\u2800")
        contact.fill("Contacto ficticio")
        other_find('#config [name="name"]').fill(other_name)
        other_find('#config [name="hours"]').fill(other_hours)
        other_find('#config button[type="submit"]').click()
        expect(other_find("#configStatus")).to_contain_text("Configuración guardada")
        other_find("#returnToTrial").click()
        other_find("#tryBeforeSignup").click()
        expect(other_find("#widgetReview")).to_be_hidden()
        expect(other_find("#question")).to_have_value("Mensaje ficticio pendiente")
        expect(other_find("#botname")).to_have_text(other_name)
        for message in ("Horario", "Quiero cita", "No sé"):
            other_find("#question").fill(message)
            other_find("#sendChat").click()
            expect(other_find("#sendChat")).to_be_enabled()
        expect(other_find("#messages")).to_contain_text(other_hours)
        other_find("#slot").select_option(value=SLOT)
        other_find("#bookBtn").click()
        expect(other_find("#messages")).to_contain_text("Solicitud SIMULADA guardada para " + SLOT)
        other_find("#closeWorkshop").click()

        def verify_other_workshop():
            fresh.reload()
            expect(other_find("#trialHistory")).to_be_visible()
            expect(other_find("#trialAgenda")).to_contain_text("Sin huecos de ejemplo")
            other_find("#reviewTrialHistory").click()
            expect(other_find('#config [name="name"]')).to_have_value(other_name)
            expect(other_find('#config [name="hours"]')).to_have_value(other_hours)
            for panel in ("client", "admin"):
                fresh.goto(URL + "#/" + panel)
                rows = other_find("#" + panel + "Bookings .record")
                expect(rows).to_have_count(1)
                expect(rows).to_contain_text(SLOT + " · SIMULADA")
                expect(rows.get_by_role("button", name="Cancelar solicitud de ejemplo · " + SLOT,
                                        exact=True)).to_be_visible()
            expect(other_find("#leads select")).to_have_count(0)
            fresh.goto(URL + "#tarifas")

        verify_other_workshop()
        find("#adminBookingsPlans").click()
        expect(page).to_have_url(URL + "#tarifas")
        expect(find("#tarifas")).to_be_focused()
        check_width("#beforeSignup")
        expect(find("#trialAgenda")).to_contain_text("Sin huecos de ejemplo")
        expect(find("#trialAgenda")).to_contain_text("están ocupados")
        expect(find("#trialAgenda")).to_contain_text("Lunes 09:00 sin cancelar citas")
        check_width("#trialAgenda")
        find("#trialGoal").select_option("visits")
        expect(find("#trialGuide")).not_to_contain_text("Quiero cita")
        find("#tryBeforeSignup").click()
        expect(find("#widgetGuide")).to_contain_text("Sin huecos de ejemplo")
        expect(find("#widgetGuide")).not_to_contain_text("Elige una hora")
        check_width("#widgetReview")
        find("#widgetReview").press("Enter")
        expect(find('#config [name="hours"]')).to_be_focused()
        find("#returnToTrial").click()
        expect(find("#trialVisit")).to_be_visible()
        expect(find("#beforeSignup")).to_contain_text("sin alta ni cobros")
        expect(find("#beforeSignup").get_by_text("Elegir un plan no activa un servicio de IA")).to_be_visible()
        expect(find("#beforeSignup")).to_contain_text("La consulta no inicia la prueba")
        expect(find("#beforeSignup")).to_contain_text("no se sincroniza entre dispositivos")
        expect(find("#beforeSignup")).to_contain_text("no crea una cuenta")
        def check_copy():
            # Sustituir la API en esta página antes de pulsar. Nunca usar el portapapeles real.
            page.evaluate("""() => {
                const mock = {writeText: async text => { window.copiedDraft = text; }};
                Object.defineProperty(navigator, 'clipboard', {configurable: true, value: mock});
                if (navigator.clipboard !== mock) throw Error('Portapapeles sin aislar');
            }""")
            copy = find("#copyPlan")
            status = find("#copyStatus")
            draft = find("#planText")
            expect(status).to_be_empty()
            copy.click()
            expect(status).to_contain_text("Mensaje copiado")
            if not draft.evaluate("field => field.value && window.copiedDraft === field.value"):
                raise AssertionError("El texto copiado no coincide con el plan visible")

            page.evaluate("""() => {
                navigator.clipboard.writeText = async () => { throw new DOMException('', 'NotAllowedError'); };
            }""")
            copy.click()
            expect(status).to_contain_text("Selecciona Copiar")
            expect(draft).to_be_focused()
            if not draft.evaluate("f => f.selectionStart === 0 && f.selectionEnd === f.value.length"):
                raise AssertionError("Falta seleccionar el mensaje completo para la copia manual")

        def check_drafts():
            check_width("#plans")
            expect(find("#plans .card")).to_have_count(3)
            for name, price in (("Básico", 15), ("Profesional", 25), ("Premium", 50)):
                card = find("#plans .card").filter(has_text=name)
                expect(card).to_contain_text(f"{price} €/mes")
                button = card.get_by_role("button", name=f"Contratar por correo el plan {name}", exact=True)
                button.click()
                check_width("#contactPlan")
                plan = f"{name} · {price} €/mes"
                expect(find("#planTitle")).to_have_text("Contratar " + plan)
                # No registrar la dirección ni el contenido en los errores.
                valid = page.evaluate("""([plan, ...excluded]) => {
                    const link = new URL(window.demoMail);
                    const draft = document.querySelector('#planText').value;
                    return link.protocol === 'mailto:' &&
                        link.href === document.querySelector('#openMail').href &&
                        link.searchParams.get('body') === draft &&
                        draft.includes(plan) && draft.includes('7 días') &&
                        !excluded.some(value => decodeURIComponent(link.href).includes(value));
                }""", [plan, NAME, HOURS, SLOT])
                if not valid:
                    raise AssertionError(f"Borrador incorrecto para {name}")
                check_copy()
                expect(page).to_have_url(URL + "#tarifas")
                expect(find("#trialVisit")).to_be_visible()

            if slow_copy:
                # Premium sigue pendiente cuando se elige Básico.
                page.evaluate("""() => {
                    navigator.clipboard.writeText = text => new Promise(resolve => {
                        window.finishCopy = () => { window.copiedDraft = text; resolve(); };
                    });
                }""")
                find("#copyPlan").click()
                find("#plans").get_by_role("button", name="Contratar por correo el plan Básico", exact=True).click()
                expect(find("#planTitle")).to_contain_text("Básico")
                page.evaluate("() => window.finishCopy()")
                if page.evaluate("""() => document.querySelector('#copyStatus').textContent.includes('Mensaje copiado')
                        && window.copiedDraft !== document.querySelector('#planText').value"""):
                    raise AssertionError("Básico indica copia correcta aunque se copió Premium")

        # Tras la visita a Cliente, probar los planes y volver a la cita en Administración.
        check_width("#trialVisit")
        expect(find("#trialHistory")).to_be_hidden()
        for panel in ("client", "admin"):
            if panel == "admin":
                check_drafts()
            find("#" + panel + "TrialVisit").click()
            expect(find("#" + panel + "Bookings .record strong")).to_be_focused()
            if panel == "admin":
                page.reload()
                expect(find("#leads select")).to_have_value("interesado")
                expect(summary).to_contain_text(potential)
                expect(find("#count")).to_contain_text("0 cobros")
                expect(find("#adminBookings .record")).to_have_count(1)
                expect(find("#adminBookings .record")).to_contain_text(SLOT + " · SIMULADA")
            find("#" + panel + "BookingsPlans").click()
            expect(page).to_have_url(URL + "#tarifas")
            expect(find("#contactPlan")).to_be_hidden()
        page.reload()
        expect(find("#trialAgenda")).to_contain_text("Sin huecos de ejemplo")
        expect(find("#trialAgenda")).to_contain_text("están ocupados")
        expect(find("#trialAgenda")).to_contain_text("Lunes 09:00 sin cancelar citas")
        check_width("#trialAgenda")
        expect(find("#trialVisit")).to_be_hidden()
        expect(find("#contactPlan")).to_be_hidden()
        # Solo se cancela la simulación del contexto aislado de esta prueba.
        check_width("#trialHistory")
        expect(find("#trialHistory")).not_to_contain_text(SLOT)
        find("#reviewTrialHistory").click()
        expect(page).to_have_url(URL + "#/client")
        expect(find("#clientAgendaTitle")).to_be_focused()
        expect(find("#clientBookings .record")).to_have_count(1)
        expect(find("#clientBookings .record")).to_contain_text(SLOT + " · SIMULADA")
        hours = find('#config [name="hours"]')
        hours.fill("Lunes de 9 a 12")
        prompts = []
        def decline_hours(dialog):
            prompts.append(dialog.message)
            dialog.dismiss()
        page.once("dialog", decline_hours)
        find('#config button[type="submit"]').click()
        if len(prompts) != 1 or SLOT not in prompts[0]:
            raise AssertionError("Falta el aviso de cita fuera de horario")
        expect(hours).to_have_value("Lunes de 9 a 12")
        expect(find("#schedulePreview")).to_contain_text("Sin guardar")
        page.reload()
        expect(hours).to_have_value(HOURS)
        # Confirmar la reducción y resolver el conflicto desde Administración.
        hours.fill("Lunes de 9 a 10")
        def accept_hours(dialog):
            if dialog.type == "confirm" and "fuera del nuevo horario" in dialog.message and SLOT in dialog.message:
                dialog.accept()
            else:
                errors.append("Aviso de horario inesperado")
                dialog.dismiss()
        page.once("dialog", accept_hours)
        find('#config button[type="submit"]').click()
        expect(find("#clientBookings .record")).to_contain_text("Fuera del horario")
        page.goto(URL + "#/admin")
        record = find("#adminBookings .record")
        expect(record).to_contain_text("Elige otro hueco")
        moved_slot = "Lunes 09:00"
        record.locator("select").select_option(value=moved_slot)
        record.get_by_role("button", name="Cambiar horario simulado").click()
        expect(record).to_contain_text(moved_slot + " · SIMULADA")
        expect(record).not_to_contain_text("Fuera del horario")
        verify_other_workshop()
        expect(second("#slot")).to_be_disabled()
        page.goto(URL + "#/client")
        page.reload()
        expect(find("#clientBookings .record")).to_have_count(1)
        expect(find("#clientBookings .record")).not_to_contain_text("Fuera del horario")
        cancel = find("#clientBookings").get_by_role("button", name="Cancelar solicitud de ejemplo · " + moved_slot, exact=True)
        expect(cancel).to_have_count(1)
        def confirm_demo(dialog):
            if dialog.type == "confirm" and dialog.message.startswith("¿Cancelar esta cita simulada?\n" + moved_slot + "\n"):
                dialog.accept()
            else:
                errors.append("Confirmación inesperada")
                dialog.dismiss()
        page.once("dialog", confirm_demo)
        cancel.click()
        expect(second("#slot")).to_be_enabled()
        expect(second("#slot")).to_have_value("")
        expect(second("#bookBtn")).to_be_disabled()
        second("#slot").select_option(value=moved_slot)
        expect(second("#bookBtn")).to_be_enabled()
        find("#clientBookingsPlans").click()
        expect(find("#trialHistory")).to_be_hidden()
        expect(find("#trialVisit")).to_be_hidden()
        verify_other_workshop()
        if len(separate.pages) != 1:
            raise AssertionError("Ventana inesperada en el segundo taller")
        waiting.close()
        if errors or len(context.pages) != 1:
            raise AssertionError(errors or "Ventana inesperada")
        print(f"Recorrido simulado correcto a {width} × {height}")
    finally:
        if separate is not None:
            separate.close()
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--pages", action="store_true")
    parser.add_argument("--publicacion", action="store_true",
                        help="Comprobar Pages antes del recorrido local en navegador")
    mode.add_argument("--estructura", action="store_true")
    mode.add_argument("--motor", choices=("chromium", "webkit"), default="chromium")
    parser.add_argument("--chromium-local", type=Path, help="Ruta a Chromium instalado")
    parser.add_argument("--resumen-en-vivo", action="store_true",
                        help="Exige actualizar el resumen sin recargar (#173)")
    mode.add_argument("--sin-red", action="store_true", help="Prueba de caché móvil en Chromium")
    parser.add_argument("--copia-lenta", action="store_true", help="Verificar copia pendiente al cambiar de plan")
    args = parser.parse_args()
    if args.copia_lenta and (args.pages or args.estructura or args.sin_red):
        parser.error("--copia-lenta requiere navegador")
    if args.publicacion and (args.pages or args.estructura or args.sin_red):
        parser.error("--publicacion requiere el recorrido en navegador")
    if args.resumen_en_vivo and (args.pages or args.estructura or args.sin_red):
        parser.error("--resumen-en-vivo requiere navegador")
    if args.chromium_local and (args.pages or args.estructura or args.motor != "chromium"):
        parser.error("--chromium-local solo se admite para la prueba de Chromium")
    if args.pages or args.publicacion:
        check_pages(ROOT)
    if args.pages:
        raise SystemExit(0)
    source = (ROOT / "index.html").read_text(encoding="utf-8")
    mobile_source = (ROOT / "movil/index.html").read_text(encoding="utf-8")
    check_structure(source, mobile_source)
    print("Estructura HTML correcta. Navegador aún sin comprobar.")
    if not args.estructura:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            executable = str(args.chromium_local.resolve()) if args.chromium_local else None
            browser = getattr(pw, args.motor).launch(executable_path=executable)
            try:
                if args.sin_red:
                    check_offline(browser)
                    raise SystemExit(0)
                for size in [(375, 812), (1366, 768)]:
                    run(browser, *size, source, mobile_source, args.resumen_en_vivo, args.copia_lenta)
            finally:
                browser.close()
