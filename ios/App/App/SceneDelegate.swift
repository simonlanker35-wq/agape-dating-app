import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var privacyCover: UIView?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CAPBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // Members' photos stay private. iOS does not let an app block a screenshot, only notice it.
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(screenshotTaken), name: UIApplication.userDidTakeScreenshotNotification, object: nil)
        center.addObserver(self, selector: #selector(recordingChanged), name: UIScreen.capturedDidChangeNotification, object: nil)
        recordingChanged()
    }

    // While the screen is recorded or mirrored, the app is hidden behind a blur
    @objc private func recordingChanged() {
        guard let window = window else { return }
        if window.screen.isCaptured {
            guard privacyCover == nil else { return }
            let cover = UIVisualEffectView(effect: UIBlurEffect(style: .systemThickMaterial))
            cover.frame = window.bounds
            cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            let label = UILabel(frame: cover.bounds.insetBy(dx: 32, dy: 0))
            label.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            label.text = "Agape is hidden while your screen is being recorded or shared, to protect our members' photos."
            label.numberOfLines = 0
            label.textAlignment = .center
            cover.contentView.addSubview(label)
            window.addSubview(cover)
            privacyCover = cover
        } else {
            privacyCover?.removeFromSuperview()
            privacyCover = nil
        }
    }

    @objc private func screenshotTaken() {
        guard let root = window?.rootViewController, root.presentedViewController == nil else { return }
        let alert = UIAlertController(title: "Please keep photos private", message: "Members share their photos only inside Agape. Please delete the screenshot if it shows someone else.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        root.present(alert, animated: true)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
