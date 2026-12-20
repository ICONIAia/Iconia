import SwiftUI
import Foundation

@main
struct IconIAApp: App {
    var body: some Scene {
        WindowGroup { Assistant().tint(Color(red: 0.1, green: 0.55, blue: 0.47)) }
    }
}

struct Assistant: View {
    @AppStorage("business") private var business = ""
    @AppStorage("hours") private var hours = ""
    @AppStorage("services") private var services = ""
    @AppStorage("booking") private var booking = ""
    @AppStorage("contact") private var contact = ""
    @State private var question = ""
    @State private var draft = ""
    @State private var tab = 0

    private let prompts = ["Horarios", "Precios", "Reservas", "Contacto"]
    private let support = "mioaragheorghe9@gmail.com"

    private func prepare(_ query: String) {
        let q = query.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_ES"))
        let rules: [([String], String)] = [
            (["horario","abri","cier","abiert","hora"], hours),
            (["precio","cuanto","tarifa","cuesta","servicio","menu"], services),
            (["cita","reserv","mesa","turno"], booking),
            (["contact","hablar","asistente","correo","telefono","humano","persona real"], contact)
        ]
        let selected = rules.filter { keys, _ in keys.contains { q.contains($0) } }
        let values = selected.map { $0.1.trimmingCharacters(in: .whitespacesAndNewlines) }
        guard !values.isEmpty, !values.contains("") else {
            draft = ""
            feedback = selected.isEmpty ? "Elige un tema o escribe una respuesta personalizada." : "Completa este dato en Mi negocio para generar la respuesta."
            return
        }
        feedback = ""
        let name = business.trimmingCharacters(in: .whitespacesAndNewlines)
        draft = (name.isEmpty ? "¡Hola!" : "¡Hola! Gracias por contactar con \(name).") + "\n\n" + values.joined(separator: "\n")
    }

    @State private var feedback = ""
    var body: some View {
        TabView(selection: $tab) {
            NavigationStack {
                Form {
                    Section {
                        Text("Prepara una respuesta para tu cliente. Revísala antes de compartirla.")
                        if business.isEmpty {
                            Button("Configurar mi negocio") { tab = 1 }
                        }
                        TextField("Pregunta de tu cliente", text: $question, axis: .vertical)
                            .lineLimit(1...4)
                            .onChange(of: question) { _ in draft = ""; feedback = "" }
                        Button("Preparar respuesta") { prepare(question) }
                            .disabled(question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                    Section("Respuestas rápidas") {
                        ForEach(prompts, id: \.self) { prompt in
                            Button(prompt) { prepare(prompt) }
                        }
                    }
                    Section("Tu respuesta") {
                        if !feedback.isEmpty { Text(feedback).foregroundStyle(.secondary) }
                        TextEditor(text: $draft).frame(minHeight: 100).accessibilityLabel("Editar respuesta")
                        ShareLink(item: draft) { Label("Compartir respuesta", systemImage: "square.and.arrow.up") }
                            .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        Button("Nueva consulta") { question = ""; draft = ""; feedback = "" }
                    }
                }
                .navigationTitle("IconIA")
                .scrollDismissesKeyboard(.interactively)
            }.tabItem { Label("Asistente", systemImage: "message") }.tag(0)
            NavigationStack {
                Form {
                    Section("Datos públicos de tu negocio") {
                        TextField("Nombre comercial", text: $business)
                        TextField("Horarios de apertura", text: $hours, axis: .vertical)
                        TextField("Servicios y precios", text: $services, axis: .vertical)
                        TextField("Cómo pedir cita o reservar", text: $booking, axis: .vertical)
                        TextField("Contacto del negocio", text: $contact, axis: .vertical)
                    }
                    Section("Privacidad") {
                        Text("Los datos del negocio se guardan en este dispositivo. Las consultas y los borradores se procesan con reglas locales. Solo se comparte el texto que tú decidas enviar. Evita introducir datos personales de clientes.")
                        Button("Borrar datos locales", role: .destructive) { confirm = true }
                            .confirmationDialog("¿Borrar la configuración y el borrador?", isPresented: $confirm, titleVisibility: .visible) {
                                Button("Borrar", role: .destructive) {
                                    business = ""; hours = ""; services = ""; booking = ""; contact = ""
                                    question = ""; draft = ""; feedback = ""
                                }
                            }
                    }
                    Section("Hablar con el equipo de IconIA") {
                        Text(support).textSelection(.enabled)
                        if let url = URL(string: "mailto:" + support) { Link("Escribir a IconIA", destination: url) }
                    }
                }.navigationTitle("Mi negocio")
            }.tabItem { Label("Mi negocio", systemImage: "building.2") }.tag(1)
        }
    }
    @State private var confirm = false
}
