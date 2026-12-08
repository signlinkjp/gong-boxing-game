import UIKit
import Capacitor
import Foundation
import StoreKit

/* FIVE PUNCH!! — the iOS app entry point.
 *
 * `npx cap add ios` が作る AppDelegate を置き換える。中身は3つ:
 *
 *   1. アプリのデリゲート（テンプレートそのまま）
 *   2. FivePunchBridgeViewController — このアプリが実際に動かす Capacitor の
 *      ビューコントローラ。PRO の StoreKit プラグインをブリッジに自分で渡す
 *   3. PRO（買い切り ¥300）の StoreKit 2 プラグイン
 *
 * プラグインを packageClassList に任せず、ここで登録する理由:
 * そのリストは実行時に NSClassFromString で解決され、端末で見つからないと
 * 課金画面まで来ても StoreKit に届かず、購入が必ず失敗する。ここで
 * インスタンスを作れば、クラスが無いことはビルドエラーになる
 * （IAI!! / NIN×2 / ICE WOLF と同じ方式で、実際に購入できる形）。
 */

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

/// このアプリのブリッジ。SceneDelegate がこれを root にする。
/// `capacitorDidLoad()` は WebView が最初のページを読む前に走るので、
/// ここでプラグインを渡せば index.html の PRO シートが最初の1回から
/// StoreKit を見つけられる。
final class FivePunchBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(FivePunchStoreKitPlugin())
    }
}

/* FIVE PUNCH!! PRO（買い切り ¥300）の StoreKit 2 ブリッジ。
   非消耗型の1アイテム。ここは Apple が言ったことだけを返し、
   画面の判断は index.html の PRO モジュールが持つ。

   jsName は "GongBoxingPro"。T-maks Game Box の中では、この名前が無いときに
   ボックスの "StoreKit" アダプタ（パス）が同じ形で答える。JS 側は
   purchased / entitled のどちらでも受けるので、両方の環境で同じコードが動く。

   失敗には必ず短い `SK: …` の理由を付ける（PRO シートが小さく表示する）:
     getProducts  → 商品が空なら `diag: "SK: empty"`（ASC に商品が無い）
     purchase     → `SK: empty <id>`、または Apple のエラー文
     restore      → AppStore.sync() のエラー（購入済みなら entitled が正） */
@objc(FivePunchStoreKitPlugin)
public class FivePunchStoreKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FivePunchStoreKitPlugin"
    public let jsName = "GongBoxingPro"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entitlement", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise)
    ]

    static let defaultProductID = "jp.signlink.GongBoxing.pro"

    private var updatesTask: Task<Void, Never>?

    override public func load() {
        guard #available(iOS 15.0, *) else { return }
        /* ほかの端末からの購入や、途中で止まった購入がここに来る。
           アプリは自分の権利を自分で読むので、Web 側へは何も押し込まない。 */
        updatesTask = Task.detached {
            for await result in Transaction.updates {
                if case .verified(let transaction) = result {
                    await transaction.finish()
                }
            }
        }
    }

    deinit {
        updatesTask?.cancel()
    }

    private func productID(_ call: CAPPluginCall) -> String {
        let value = call.getString("productId") ?? call.getString("id") ?? FivePunchStoreKitPlugin.defaultProductID
        return value.isEmpty ? FivePunchStoreKitPlugin.defaultProductID : value
    }

    private static func reason(_ error: Error) -> String {
        let text = error.localizedDescription.replacingOccurrences(of: "\n", with: " ")
        return text.isEmpty ? "unknown error" : text
    }

    @objc public func getProducts(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.reject("SK: needs iOS 15", "SK_IOS", nil)
            return
        }
        let ids = call.getArray("ids", String.self) ?? [FivePunchStoreKitPlugin.defaultProductID]
        Task {
            do {
                let products = try await Product.products(for: ids)
                let list: [[String: Any]] = products.map { product in
                    [
                        "id": product.id,
                        "displayName": product.displayName,
                        "description": product.description,
                        "displayPrice": product.displayPrice,
                        "price": "\(product.price)",
                        "currencyCode": product.priceFormatStyle.currencyCode
                    ]
                }
                var answer: [String: Any] = ["products": list, "ids": ids]
                if list.isEmpty {
                    /* 静かに失敗して「動く店」に見えていた経路を、ここで名指しする。 */
                    answer["diag"] = "SK: empty"
                    answer["message"] = "SK: empty — App Store returned no product for \(ids.joined(separator: ", ")). The product must exist in App Store Connect as 提出準備完了 and the paid apps agreement must be active."
                }
                call.resolve(answer)
            } catch {
                call.reject("SK: \(FivePunchStoreKitPlugin.reason(error))", "SK_ERROR", error)
            }
        }
    }

    @objc public func entitlement(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.resolve(["purchased": false, "entitled": false, "diag": "SK: needs iOS 15"])
            return
        }
        let id = productID(call)
        Task {
            let owned = await FivePunchStoreKitPlugin.owns(id)
            call.resolve([
                "purchased": owned,
                "entitled": owned,
                "source": owned ? "appstore" : "none",
                "fresh": true
            ])
        }
    }

    @objc public func purchase(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.reject("SK: needs iOS 15", "SK_IOS", nil)
            return
        }
        let id = productID(call)
        Task { @MainActor in
            do {
                guard let product = try await Product.products(for: [id]).first else {
                    call.resolve([
                        "status": "failed",
                        "purchased": false,
                        "entitled": false,
                        "reason": "empty",
                        "diag": "SK: empty \(id)"
                    ])
                    return
                }
                switch try await product.purchase() {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        await transaction.finish()
                        call.resolve([
                            "status": "purchased",
                            "purchased": true,
                            "entitled": true,
                            "transactionId": String(transaction.id)
                        ])
                    case .unverified:
                        call.resolve([
                            "status": "failed",
                            "purchased": false,
                            "entitled": false,
                            "reason": "unverified",
                            "diag": "SK: unverified"
                        ])
                    }
                case .pending:
                    call.resolve(["status": "pending", "purchased": false, "entitled": false])
                case .userCancelled:
                    call.resolve(["status": "cancelled", "purchased": false, "entitled": false, "reason": "cancelled"])
                @unknown default:
                    call.resolve([
                        "status": "failed",
                        "purchased": false,
                        "entitled": false,
                        "reason": "unknown",
                        "diag": "SK: unknown purchase result"
                    ])
                }
            } catch {
                call.reject("SK: \(FivePunchStoreKitPlugin.reason(error))", "SK_ERROR", error)
            }
        }
    }

    @objc public func restore(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.resolve(["purchased": false, "entitled": false, "diag": "SK: needs iOS 15"])
            return
        }
        let id = productID(call)
        Task {
            var syncError: String?
            do {
                try await AppStore.sync()
            } catch {
                /* サインインのシートを閉じても、下の確認はこの端末の知識で答える */
                syncError = "SK: \(FivePunchStoreKitPlugin.reason(error))"
            }
            let owned = await FivePunchStoreKitPlugin.owns(id)
            var answer: [String: Any] = [
                "purchased": owned,
                "entitled": owned,
                "restored": owned ? 1 : 0
            ]
            if let syncError = syncError, !owned {
                answer["diag"] = syncError
            }
            call.resolve(answer)
        }
    }

    /// 検証済みで、取り消されていない購入だけ true
    static func owns(_ productID: String) async -> Bool {
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result else { continue }
            if transaction.productID == productID && transaction.revocationDate == nil {
                return true
            }
        }
        return false
    }
}
