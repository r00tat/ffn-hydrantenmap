import UIKit

/// Keeps the web view inside the safe area, like the system bar padding of the
/// Android app. The web app then needs no insets of its own.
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
            shell.view.bottomAnchor.constraint(equalTo: area.bottomAnchor),
            shell.view.leadingAnchor.constraint(equalTo: area.leadingAnchor),
            shell.view.trailingAnchor.constraint(equalTo: area.trailingAnchor),
        ])
        shell.didMove(toParent: self)
    }

    override var childForStatusBarStyle: UIViewController? { shell }
    override var childForStatusBarHidden: UIViewController? { shell }
}
