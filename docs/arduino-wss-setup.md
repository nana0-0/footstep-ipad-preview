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
- この再確認ではMQTT認証情報や振動指示を送信していません。MQTT認証と、このWSS経由でのArduino応答・振動確認はまだです。
- 以前の `ihavenojob.work:1883` 経由では、2026年12月7日にArduinoからSYNC返信を受信できています。

## Web画面での接続

1. 右上のArduino「未接続」を押します。
2. 上記WSS接続先と、MQTTサーバーで許可されているユーザー名・パスワードを入力します。トピックは `footstep` です。
3. 接続ボタンを押します。認証情報はタブ内のメモリだけに保持し、公開リポジトリやブラウザストレージに保存しません。

Web画面は `footstep/latency/v1/reply` を購読し、`footstep` へ `SYNC,<run>,<seq>` を送ります。Arduinoから一致する返信を受け取った場合だけ「接続済み」と表示します。SYNC自体では振動しません。

自動歩行・コントローラー操作を開始した後は、`START`、接地ごとの `LEFT` / `RIGHT`、停止時の `STOP` を送ります。QoS 0・retain無効で、未接続中の歩行信号は蓄積しません。同じトピックを使うUnityと同時に歩行を実行しないでください。
