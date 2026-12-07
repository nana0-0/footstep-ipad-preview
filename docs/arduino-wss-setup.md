# MQTTサーバー管理者向け：ブラウザ接続の追加

依頼内容：既存の `ihavenojob.work:1883` を残し、同じMQTTブローカーへ接続できる **`wss://ihavenojob.work/mqtt`** を追加してください。

現在の確認結果：

- 既存の1883接続は正常で、Arduinoから振動を起こさないSYNC応答を受信できました。
- HTTPSの `/mqtt` は通常のHTTP 200を返しており、WebSocketへのアップグレードは確認できませんでした。
- 8084・8884のWSS候補はタイムアウトしました。別のWSS入口が既にある場合は、そのURLを利用できます。
- Webサイトは `https://nana0-0.github.io/footstep-ipad-preview/` です。GitHub Pagesはサーバー側のMQTT TCP中継を実行できないため、ブラウザからWSSで直接接続します。

以下は **MosquittoとCaddyを使用している場合の構成例** です。HTTP応答からCaddyの使用は確認できましたが、ブローカーの製品・設定ファイル・認証方式は未確認です。現行設定に合わせて管理者が統合してください。

## Mosquitto側の例

既存1883リスナーを維持したまま、Caddyと同じホスト上にWebSocketリスナーを追加します。

```conf
listener 9001 127.0.0.1
protocol websockets
```

既存の認証とACLがこのリスナーにも適用されることを確認してください。`per_listener_settings true` の構成では、WebSocketリスナーにも既存と同等の認証・ACL設定が必要です。匿名接続を有効にする必要はありません。9001をインターネットへ公開する必要もありません。

## Caddy側の例

既存の `ihavenojob.work` サイトブロック内で `/mqtt` をWebSocketリスナーへ転送します。既存のサイト処理はフォールバックの `handle` に保持します。

```caddyfile
# 既存の ihavenojob.work { ... } 内へ統合する構成例
handle /mqtt {
    reverse_proxy 127.0.0.1:9001
}
handle {
    # 現在のサイト処理をここに保持
}
```

この例をそのまま既存設定全体に上書きしないでください。Caddyは `reverse_proxy` でWebSocketを扱えます。外部への入口は既存のHTTPS 443で、有効な証明書を使います。

設定検証後、サーバーの運用手順に従って反映してください。Mosquittoのリスナー変更はリロードだけでは反映できないため、再起動が必要です。ブローカー再起動後、Arduino側が切断したままの場合はArduinoも再起動してください。現行Arduinoスケッチでは、起動後のMQTT再接続ループは確認できていません。

## ブラウザ側の設定と確認

「Arduino接続」の「未接続」を押すと接続設定が開きます。

- WSS接続先：`wss://ihavenojob.work/mqtt`（別URLの場合は変更）
- ユーザー名・パスワード：既存の認証情報を入力（公開リポジトリには含めていません）
- トピック：`footstep`

ブラウザは `footstep/latency/v1/reply` を購読し、`footstep` へ `SYNC,<run>,<seq>` を送り、Arduinoの返信を確認してから「接続済み」にします。SYNC自体では振動しません。このため、ユーザーには両トピックへの必要な権限が必要です。

歩行開始後は `START`、接地ごとに `LEFT` / `RIGHT`、停止時に `STOP` を送ります。QoS 0・retain無効で、未接続時の信号は蓄積しません。8秒以上Arduino応答を確認できない場合は歩行を止めて接続を解除します。異常切断に備えたLast Willは `STOP` です。同じトピックを使うUnityとは同時に歩行を実行しないでください。

参考：

- https://mosquitto.org/man/mosquitto-conf-5.html
- https://caddyserver.com/docs/caddyfile/directives/reverse_proxy
- https://caddyserver.com/docs/caddyfile/directives/handle
