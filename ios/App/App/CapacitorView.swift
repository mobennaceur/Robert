import Capacitor
import SwiftUI

/// Affiche l'application web livrée dans le paquet. Aucune page n'est chargée depuis Internet.
struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CAPBridgeViewController {
        CAPBridgeViewController()
    }

    func updateUIViewController(_ controller: CAPBridgeViewController, context: Context) {}
}
