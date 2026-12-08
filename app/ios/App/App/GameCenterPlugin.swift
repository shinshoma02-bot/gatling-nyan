import Foundation
import UIKit
import GameKit
import Capacitor

// Game Center の薄いブリッジ（GameKit を Web 側（JS）から呼べるようにするだけ）。アプリ版（iOS）専用。
// JS からは window.Capacitor.Plugins.GameCenter として呼ぶ（js/gamecenter.js）。
@objc(GameCenterPlugin)
public class GameCenterPlugin: CAPPlugin, CAPBridgedPlugin, GKGameCenterControllerDelegate {
    public let identifier = "GameCenterPlugin"
    public let jsName = "GameCenter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "submitScore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showLeaderboards", returnType: CAPPluginReturnPromise),
    ]

    // サインインの結果を待っている呼び出し（起動時の1回だけ使う）
    private var waitingSignIn: [CAPPluginCall] = []

    // 静かにサインインを試す。サインイン画面は出さない。取れなければ signedIn: false を返す
    @objc func signIn(_ call: CAPPluginCall) {
        if GKLocalPlayer.local.isAuthenticated {
            call.resolve(["signedIn": true])
            return
        }
        waitingSignIn.append(call)
        GKLocalPlayer.local.authenticateHandler = { [weak self] _, _ in
            // 第1引数（サインイン画面）が返る時も、ここでは出さず、今の状態で答える
            guard let self = self else { return }
            let ok = GKLocalPlayer.local.isAuthenticated
            let calls = self.waitingSignIn
            self.waitingSignIn = []
            calls.forEach { $0.resolve(["signedIn": ok]) }
        }
    }

    // リーダーボードへスコアを送る（board と value）。サインインしていなければ失敗にする
    @objc func submitScore(_ call: CAPPluginCall) {
        guard GKLocalPlayer.local.isAuthenticated else {
            call.reject("not signed in")
            return
        }
        guard let board = call.getString("board"), let value = call.getInt("value") else {
            call.reject("board and value are required")
            return
        }
        GKLeaderboard.submitScore(value, context: 0, player: GKLocalPlayer.local, leaderboardIDs: [board]) { error in
            if let error = error {
                call.reject(error.localizedDescription)
            } else {
                call.resolve()
            }
        }
    }

    // Game Center のリーダーボード画面を開く（Apple の標準の画面）
    @objc func showLeaderboards(_ call: CAPPluginCall) {
        guard GKLocalPlayer.local.isAuthenticated else {
            call.reject("not signed in")
            return
        }
        DispatchQueue.main.async {
            let vc = GKGameCenterViewController(state: .leaderboards)
            vc.gameCenterDelegate = self
            self.bridge?.viewController?.present(vc, animated: true, completion: nil)
            call.resolve()
        }
    }

    public func gameCenterViewControllerDidFinish(_ gameCenterViewController: GKGameCenterViewController) {
        gameCenterViewController.dismiss(animated: true, completion: nil)
    }
}
