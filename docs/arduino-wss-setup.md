# WSS接続先と確認事項

管理者から共有された接続先は次のURLです。Web画面の接続設定の初期値にも反映しています。

```text
wss://mqtt.s.ihavenojob.work/mqtt
```

GitHub Pagesの画面： https://nana0-0.github.io/footstep-ipad-preview/

## 2026年12月8日の確認結果

- ホスト名は `172.104.115.7` に解決し、443番ポートには到達しました。
- 認証情報を使わないWebSocket接続とHTTPS接続の両方で、TLSハンドシェイク中にサーバーから `tlsv1 alert internal error` が返りました。
- HTTPの `/mqtt` ルートの確認やMQTT認証より前で失敗しています。ユーザー名・パスワードやclientIDの検証にはまだ進めていません。
- 原因が証明書か、ホスト名に対するTLS設定か、別のサーバー設定かは未確認です。
- 以前の `ihavenojob.work:1883` 経由では、2026年12月7日にArduinoからSYNC返信を受信できています。新しいWSS接続先を経由したArduino返信は未確認です。

管理者の方には、接続先のホスト名が `mqtt.s.ihavenojob.work` で正しいこと、その名前に対する443番のTLS設定・証明書が有効であることを確認してください。サーバーログにTLSエラーの詳細が出ている可能性があります。

認証情報を使わずに再現する確認コマンド：

```sh
curl -Iv https://mqtt.s.ihavenojob.work/mqtt
```

証明書の検証を無効にして接続する必要はありません。TLS接続が成功した後、`/mqtt` がMQTTのWebSocket接続を受け付けることを確認します。ブラウザからの接続元Originは `https://nana0-0.github.io`、WebSocketのサブプロトコルは `mqtt` です。

## Web画面での接続

1. 右上のArduino「未接続」を押します。
2. 上記WSS接続先と、MQTTサーバーで許可されているユーザー名・パスワードを入力します。トピックは `footstep` です。
3. 接続ボタンを押します。認証情報はタブ内のメモリだけに保持し、公開リポジトリやブラウザストレージに保存しません。

Web画面は `footstep/latency/v1/reply` を購読し、`footstep` へ `SYNC,<run>,<seq>` を送ります。Arduinoから一致する返信を受け取った場合だけ「接続済み」と表示します。SYNC自体では振動しません。

自動歩行・コントローラー操作を開始した後は、`START`、接地ごとの `LEFT` / `RIGHT`、停止時の `STOP` を送ります。QoS 0・retain無効で、未接続中の歩行信号は蓄積しません。同じトピックを使うUnityと同時に歩行を実行しないでください。
