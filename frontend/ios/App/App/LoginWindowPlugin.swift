import AuthenticationServices
import Capacitor

/// 로그인 창(15_MobileApp_spec.md "로그인 창과 앱으로 돌아오기").
/// ASWebAuthenticationSession은 돌아온 주소를 로그인을 시작한 앱에만 준다.
@objc(LoginWindowPlugin)
public class LoginWindowPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LoginWindowPlugin"
    public let jsName = "LoginWindow"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)
    ]

    // 아래 값은 메인 스레드에서만 쓴다. 세션과 anchor는 창이 떠 있는 동안 붙잡아 둔다
    private var session: ASWebAuthenticationSession?
    private var anchor: WindowAnchor?
    private var pendingCall: CAPPluginCall?

    @objc func open(_ call: CAPPluginCall) {
        guard let value = call.getString("url"), let url = URL(string: value),
              let scheme = call.getString("callbackScheme") else {
            call.reject("url and callbackScheme are required")
            return
        }
        DispatchQueue.main.async {
            self.start(url: url, scheme: scheme, call: call)
        }
    }

    private func start(url: URL, scheme: String, call: CAPPluginCall) {
        cancelPrevious()
        guard let window = bridge?.viewController?.view.window else {
            call.reject("no window to present the login window")
            return
        }

        let completion: ASWebAuthenticationSession.CompletionHandler = { [weak self] callbackURL, error in
            DispatchQueue.main.async {
                // 새 창으로 바꾸면서 이미 끝낸 호출은 다시 끝내지 않는다
                guard let self = self, self.pendingCall === call else { return }
                self.clearSession()
                if let callbackURL = callbackURL {
                    call.resolve(["url": callbackURL.absoluteString])
                } else if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    call.resolve([:])
                } else {
                    call.reject("login window failed", nil, error)
                }
            }
        }

        let session: ASWebAuthenticationSession
        if #available(iOS 17.4, *) {
            session = ASWebAuthenticationSession(url: url, callback: .customScheme(scheme), completionHandler: completion)
        } else {
            session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme, completionHandler: completion)
        }
        let anchor = WindowAnchor(window)
        session.presentationContextProvider = anchor
        // 브라우저의 카카오 로그인 상태를 쓴다
        session.prefersEphemeralWebBrowserSession = false

        self.session = session
        self.anchor = anchor
        pendingCall = call
        if !session.start() {
            clearSession()
            call.reject("login window could not start")
        }
    }

    private func cancelPrevious() {
        let previousCall = pendingCall
        let previousSession = session
        clearSession()
        previousSession?.cancel()
        previousCall?.resolve([:])
    }

    private func clearSession() {
        session = nil
        anchor = nil
        pendingCall = nil
    }
}

private final class WindowAnchor: NSObject, ASWebAuthenticationPresentationContextProviding {
    private let window: UIWindow

    init(_ window: UIWindow) {
        self.window = window
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        window
    }
}
