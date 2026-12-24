import UIKit

/// Keeps the web view below the status bar and inside the side insets, like the
/// system bar padding of the Android app. The web app then needs no insets of
/// its own. At the bottom it reaches the screen edge: the home indicator floats
/// above the page, stopping at the safe area would leave an empty strip.
final class RootViewController: UIViewController {
    let shell = ShellViewController()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        addChild(shell)
        shell.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(shell.view)
        let area = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            shell.view.topAnchor.constraint(equalTo: area.topAnchor),
            shell.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            shell.view.leadingAnchor.constraint(equalTo: area.leadingAnchor),
            shell.view.trailingAnchor.constraint(equalTo: area.trailingAnchor),
        ])
        shell.didMove(toParent: self)
    }

    override var childForStatusBarStyle: UIViewController? { shell }
    override var childForStatusBarHidden: UIViewController? { shell }
}
