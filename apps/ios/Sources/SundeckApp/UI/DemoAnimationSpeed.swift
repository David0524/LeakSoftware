#if os(iOS)
    import UIKit

    /// The demo film's recording only (DemoVideoTests sets DEMO_ANIMATION_SPEED): every window's
    /// animations run that many times as fast, e.g. 0.2 for five times slower. The CI simulator
    /// draws only a few pictures a second while it animates, so the film records the animations
    /// slowed down and plays them back at normal speed with that many more pictures.
    @MainActor
    enum DemoAnimationSpeed {
        private static var observer: NSObjectProtocol?

        static func install() {
            guard
                let text = ProcessInfo.processInfo.environment["DEMO_ANIMATION_SPEED"],
                let speed = Float(text), speed > 0, speed < 1
            else { return }
            observer = NotificationCenter.default.addObserver(
                forName: UIWindow.didBecomeVisibleNotification, object: nil, queue: .main
            ) { note in
                MainActor.assumeIsolated { (note.object as? UIWindow)?.layer.speed = speed }
            }
        }
    }
#endif
