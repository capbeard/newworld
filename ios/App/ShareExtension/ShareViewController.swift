import UIKit
import UniformTypeIdentifiers

/// Polaris iOS 分享扩展（纯 UIKit，兼容 APPLICATION_EXTENSION_API_ONLY = YES）。
/// 不强依赖 App Group 能力：签名证书改写 Bundle ID 时，通过 URL Scheme (polaris://import-source)
/// 将用户主动分享的软件源链接交回主 App 完成实时解析预览与确认。
final class ShareViewController: UIViewController {
    private let cardView = UIView()
    private let titleLabel = UILabel()
    private let messageLabel = UILabel()
    private let closeButton = UIButton(type: .system)
    private let spinner = UIActivityIndicatorView(style: .medium)

    override func viewDidLoad() {
        super.viewDidLoad()
        setupUI()
        extractSharedSourceURL()
    }

    private func setupUI() {
        view.backgroundColor = UIColor.black.withAlphaComponent(0.55)

        cardView.translatesAutoresizingMaskIntoConstraints = false
        cardView.backgroundColor = UIColor(red: 0.075, green: 0.086, blue: 0.125, alpha: 1.0)
        cardView.layer.cornerRadius = 20
        cardView.layer.borderWidth = 1
        cardView.layer.borderColor = UIColor(white: 1.0, alpha: 0.1).cgColor
        view.addSubview(cardView)

        titleLabel.translatesAutoresizingMaskIntoConstraints = false
        titleLabel.font = UIFont.systemFont(ofSize: 16, weight: .semibold)
        titleLabel.textColor = UIColor(red: 0.96, green: 0.96, blue: 0.97, alpha: 1.0)
        titleLabel.textAlignment = .center
        titleLabel.text = "导入到 Polaris"
        cardView.addSubview(titleLabel)

        spinner.translatesAutoresizingMaskIntoConstraints = false
        spinner.color = UIColor(red: 0.96, green: 0.75, blue: 0.31, alpha: 1.0)
        spinner.startAnimating()
        cardView.addSubview(spinner)

        messageLabel.translatesAutoresizingMaskIntoConstraints = false
        messageLabel.font = UIFont.systemFont(ofSize: 13)
        messageLabel.textColor = UIColor(red: 0.61, green: 0.65, blue: 0.72, alpha: 1.0)
        messageLabel.textAlignment = .center
        messageLabel.numberOfLines = 0
        messageLabel.text = "正在识别软件源或 GitHub 仓库链接..."
        cardView.addSubview(messageLabel)

        closeButton.translatesAutoresizingMaskIntoConstraints = false
        closeButton.setTitle("关闭", for: .normal)
        closeButton.titleLabel?.font = UIFont.systemFont(ofSize: 14, weight: .semibold)
        closeButton.backgroundColor = UIColor(red: 0.96, green: 0.75, blue: 0.31, alpha: 1.0)
        closeButton.setTitleColor(UIColor(red: 0.035, green: 0.043, blue: 0.063, alpha: 1.0), for: .normal)
        closeButton.layer.cornerRadius = 12
        closeButton.isHidden = true
        closeButton.addTarget(self, action: #selector(handleClose), for: .touchUpInside)
        cardView.addSubview(closeButton)

        NSLayoutConstraint.activate([
            cardView.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            cardView.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 28),
            cardView.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -28),

            titleLabel.topAnchor.constraint(equalTo: cardView.topAnchor, constant: 22),
            titleLabel.leadingAnchor.constraint(equalTo: cardView.leadingAnchor, constant: 20),
            titleLabel.trailingAnchor.constraint(equalTo: cardView.trailingAnchor, constant: -20),

            spinner.topAnchor.constraint(equalTo: titleLabel.bottomAnchor, constant: 16),
            spinner.centerXAnchor.constraint(equalTo: cardView.centerXAnchor),

            messageLabel.topAnchor.constraint(equalTo: spinner.bottomAnchor, constant: 12),
            messageLabel.leadingAnchor.constraint(equalTo: cardView.leadingAnchor, constant: 20),
            messageLabel.trailingAnchor.constraint(equalTo: cardView.trailingAnchor, constant: -20),

            closeButton.topAnchor.constraint(equalTo: messageLabel.bottomAnchor, constant: 18),
            closeButton.leadingAnchor.constraint(equalTo: cardView.leadingAnchor, constant: 20),
            closeButton.trailingAnchor.constraint(equalTo: cardView.trailingAnchor, constant: -20),
            closeButton.heightAnchor.constraint(equalToConstant: 42),
            closeButton.bottomAnchor.constraint(equalTo: cardView.bottomAnchor, constant: -20)
        ])
    }

    private func showError(_ message: String) {
        DispatchQueue.main.async {
            self.spinner.stopAnimating()
            self.spinner.isHidden = true
            self.titleLabel.text = "无法导入此链接"
            self.messageLabel.text = message
            self.closeButton.isHidden = false
        }
    }

    @objc private func handleClose() {
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }

    private func extractSharedSourceURL() {
        guard let items = extensionContext?.inputItems as? [NSExtensionItem] else {
            showError("未读取到有效的分享内容。")
            return
        }

        let providers = items.compactMap { $0.attachments }.flatMap { $0 }
        if let urlProvider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.url.identifier) }) {
            urlProvider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { [weak self] item, _ in
                if let url = item as? URL {
                    self?.validateAndForward(url.absoluteString)
                } else if let str = item as? String {
                    self?.validateAndForward(str)
                } else {
                    self?.showError("无法解析分享的 URL 内容。")
                }
            }
            return
        }

        if let textProvider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) }) {
            textProvider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { [weak self] item, _ in
                if let text = item as? String, let matched = self?.firstSourceURL(in: text) {
                    self?.validateAndForward(matched)
                } else {
                    self?.showError("分享文本中未找到 http:// 或 https:// 开头的软件源链接。")
                }
            }
            return
        }

        showError("请分享 AltSource / F-Droid / Polaris JSON 软件源的 http:// 或 https:// 链接。")
    }

    private func firstSourceURL(in text: String) -> String? {
        let pattern = #"https?://[^\s<>"')\]，。；]+"#
        guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else {
            return nil
        }
        let range = NSRange(text.startIndex..<text.endIndex, in: text)
        guard let match = regex.firstMatch(in: text, options: [], range: range),
              let swiftRange = Range(match.range, in: text) else {
            return nil
        }
        return String(text[swiftRange])
    }

    private func validateAndForward(_ rawString: String) {
        let trimmed = rawString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              (scheme == "https" || scheme == "http"),
              let host = url.host?.lowercased(),
              !host.isEmpty else {
            showError("仅支持导入 https:// 或 http:// 开头的软件源链接。")
            return
        }
        if host == "t.me" || host == "telegram.me" || host == "telegram.dog" {
            showError("不支持导入 Telegram 频道链接，请分享 JSON 软件源地址。")
            return
        }

        var components = URLComponents()
        components.scheme = "polaris"
        if isGitHubRepoURL(url) {
            components.host = "import-repo"
        } else {
            components.host = "import-source"
        }
        components.queryItems = [URLQueryItem(name: "url", value: trimmed)]
        guard let deepLink = components.url else {
            showError("链接编码失败，请复制后回到应用内手动添加。")
            return
        }

        DispatchQueue.main.async {
            let opened = self.openHostApp(deepLink)
            if opened {
                self.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
            } else {
                self.showError("未能自动打开 Polaris 主应用，请回到应用内手动粘贴该链接。")
            }
        }
    }

    private func isGitHubRepoURL(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased(), host == "github.com" || host == "www.github.com" else {
            return false
        }
        let parts = url.pathComponents.filter { $0 != "/" && !$0.isEmpty }
        guard parts.count >= 2 else { return false }
        let reserved: Set<String> = ["search", "topics", "explore", "settings", "notifications", "orgs", "marketplace", "sponsors", "features", "about", "pricing", "login", "join", "collections", "trending"]
        if reserved.contains(parts[0].lowercased()) { return false }
        let third = parts.count >= 3 ? parts[2].lowercased() : ""
        if (third == "raw" || third == "blob" || third == "releases") && url.path.lowercased().hasSuffix(".json") {
            return false
        }
        if parts[1].lowercased().hasSuffix(".json") { return false }
        return true
    }

    private func openHostApp(_ url: URL) -> Bool {
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        var responder: UIResponder? = self
        while let current = responder {
            if current.responds(to: selector) {
                typealias OpenURLFunc = @convention(c) (AnyObject, Selector, NSURL, NSDictionary, AnyObject?) -> Void
                if let imp = current.method(for: selector) {
                    let fn = unsafeBitCast(imp, to: OpenURLFunc.self)
                    fn(current, selector, url as NSURL, NSDictionary(), nil)
                    return true
                }
            }
            responder = current.next
        }
        return false
    }
}
