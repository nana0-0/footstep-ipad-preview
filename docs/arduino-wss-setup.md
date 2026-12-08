# WSS接続先と確認事項

管理者から共有された接続先は次のURLです。Web画面の接続設定の初期値にも反映しています。

```text
wss://mqtt.s.ihavenojob.work/mqtt
```

GitHub Pagesの画面： https://nana0-0.github.io/footstep-ipad-preview/

## 2026年12月8日の再確認結果

- 指定URLでTLSの証明書検証とWebSocketへのアップグレードが成功しました。
- 当初の `tlsv1 alert internal error` は再確認では発生していません。
- 確認時の接続元Originは `https://nana0-0.github.io`、WebSocketのサブプロトコルは `mqtt` です。
- ユーザーの許可を得て、既存のMQTT認証情報による認証と、このWSS接続先を経由したArduinoのSYNC返信を確認しました。
- 公開ページと同じ `HapticLink` モジュールを使い、Originを `https://nana0-0.github.io` に指定したクライアントでも「接続済み」まで進むことを確認しました。
- `START`・`LEFT`・`RIGHT` は送信していません。実際の振動と、画面表示から振動までの遅延は未確認です。
- 以前の `ihavenojob.work:1883` 経由では、2026年12月7日にArduinoからSYNC返信を受信できています。

## Web画面での接続

1. 右上のArduino「未接続」を押します。
2. 上記WSS接続先と、MQTTサーバーで許可されているユーザー名・パスワードを入力します。トピックは `footstep` です。
3. 接続ボタンを押します。「このブラウザに保存して、次回から自動接続」が有効なら、接続成功後に認証情報をブラウザ内へ保存し、次回の読み込み時に自動接続します。公開リポジトリには保存しません。保存を無効にすると今回だけ接続できます。保存内容は接続設定画面から削除できます。

Web画面は `footstep/latency/v1/reply` を購読し、`footstep` へ `SYNC,<run>,<seq>` を送ります。Arduinoから一致する返信を受け取った場合だけ「接続済み」と表示します。SYNC自体では振動しません。

自動歩行・コントローラー操作を開始した後は、`START`、接地ごとの `LEFT` / `RIGHT`、停止時の `STOP` を送ります。QoS 0・retain無効で、未接続中の歩行信号は蓄積しません。同じトピックを使うUnityと同時に歩行を実行しないでください。
