# Guia de Integração Mobile em Tempo Real — Etnias 2.0 (Casa Opy)

> Este documento é independente do frontend web e destina-se às equipes de aplicativo mobile (**React Native** e **Capacitor**). Todos os exemplos usam identificadores fictícios e não contêm credenciais reais.
>
> Contratos complementares:
> - [openapi.yaml](./openapi.yaml) — Endpoints REST e `POST /api/broadcasting/auth`
> - [asyncapi.yaml](./asyncapi.yaml) — Canais privados, eventos e envelopes v1

---

## 1. Visão Geral da Arquitetura

- **Persistência oficial sempre via REST (`POST /api/community`):** mensagens, edições, leituras, notificações, chamadas e histórico de IA são gravados primeiro no servidor e só então publicados no Pusher Channels via Outbox + Redis Streams + Workers.
- **Canais 100% privados (`private-*`):** o app nunca assina canais públicos e nunca conhece `PUSHER_APP_SECRET`. A assinatura HMAC-SHA256 acontece exclusivamente no backend em `POST /api/broadcasting/auth`.
- **Mídia WebRTC fora do Pusher:** áudio e vídeo das chamadas trafegam por WebRTC utilizando o servidor STUN/TURN (`coturn`) já fornecido em `GET /api/community?view=calls` (`iceServers`).

---

## 2. Bootstrap e Autenticação (React Native)

1. Autentique a sessão do usuário na API REST e armazene o token em armazenamento seguro (`expo-secure-store` / Keychain / Keystore).
2. Consulte `GET /api/community?view=realtime_config` enviando `Authorization: Bearer <SESSION_TOKEN>`.
3. Se `enabled === true`, inicialize o SDK `@pusher/pusher-websocket-react-native` com `key`, `cluster` e um `onAuthorizer` que chama `POST /api/broadcasting/auth` com `Authorization: Bearer <SESSION_TOKEN>`.

```ts
import { Pusher } from '@pusher/pusher-websocket-react-native';

const pusher = Pusher.getInstance();

export async function connectRealtime(baseUrl: string, sessionToken: string) {
  const cfgRes = await fetch(`${baseUrl}/api/community?view=realtime_config`, {
    headers: { Authorization: `Bearer ${sessionToken}` }
  });
  const cfg = await cfgRes.json();
  if (!cfg.enabled) return null;

  await pusher.init({
    apiKey: cfg.key,
    cluster: cfg.cluster,
    onAuthorizer: async (channelName: string, socketId: string) => {
      const res = await fetch(`${baseUrl}${cfg.authEndpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`
        },
        body: JSON.stringify({ socket_id: socketId, channel_name: channelName })
      });
      if (!res.ok) throw new Error(`Auth recusada (${res.status})`);
      return await res.json(); // { auth: "<key>:<hmac>" }
    }
  });

  await pusher.connect();
  await pusher.subscribe({ channelName: cfg.channels.notifications });
  await pusher.subscribe({ channelName: cfg.channels.chat });
  await pusher.subscribe({ channelName: cfg.channels.calls });
  return cfg;
}
```

> **Apps Capacitor (Android/iOS):** o app oficial Capacitor (`apps/mobile/`) já carrega a interface web oficial de `https://etnias.site` com cookie `HttpOnly` assinado e `preview/realtime.js`. Para notificações e chamadas em segundo plano/app fechado, adicione plugins nativos FCM/APNs descritos na Seção 6.

---

## 3. Convenção de Nomes de Canais

O Pusher aceita apenas `[A-Za-z0-9_\-=@,.;]` nos nomes de canais. Utilize exatamente esta formação:

| Finalidade | Canal | Regra de Formação |
|---|---|---|
| Notificações (Maracá) | `private-user.{userId}.notifications` | `userId` = UUID v4 da conta |
| Lista de conversas e presença | `private-user.{userId}.chat` | `userId` = UUID v4 da conta |
| Conversa 1:1 (DM) | `private-chat.dm_{uuidMenor}_{uuidMaior}` | Ordenar os dois UUIDs lexicograficamente |
| Conversa em grupo: digitação, leitura e exclusão | `private-chat.group_{groupUuid}` | UUID v4 do grupo |
| Conversa em grupo: `message.created` e `message.updated` | `private-user.{userId}.chat` | `userId` = UUID v4 da conta |
| Chat com EtnIA | `private-ai-chat.etnia_{userId}` | Estritamente isolado ao dono da conta |
| Recebimento de chamadas | `private-user.{userId}.calls` | `userId` = UUID v4 da conta |
| Sinalização de chamada ativa | `private-call.{callId}` | UUID v4 da chamada ativa |

---

## 4. Fluxos de Sequência

### 4.1 Mensagem no Chat + Leitura

```mermaid
sequenceDiagram
    participant A as App Remetente
    participant API as Casa Opy REST
    participant W as Redis + Worker chat
    participant P as Pusher Channels
    participant B as App Destinatário

    A->>API: POST /api/community { action: "dm", toKey, text, clientId }
    API->>API: Persiste em community.json + Outbox
    API-->>A: 200 OK (mensagem persistida)
    API->>W: XADD stream:rt:chat
    W->>P: trigger private-chat.dm_A_B (message.created)
    W->>P: trigger private-user.B.chat (conversation.updated + unread_count)
    P-->>B: message.created (envelope v1 com event_id e seq)
    B->>B: Deduplica por event_id e renderiza
    B->>API: POST /api/community { action: "chat_read", key, messageId }
    API->>W: XADD stream:rt:chat (message.read)
    W->>P: trigger private-chat.dm_A_B (message.read)
    P-->>A: message.read
```

### 4.2 Chat Assíncrono com EtnIA (Streaming)

```mermaid
sequenceDiagram
    participant App as App Mobile
    participant API as Casa Opy REST
    participant W as Worker ai
    participant P as Pusher Channels

    App->>P: subscribe private-ai-chat.etnia_{userId}
    App->>API: POST /api/community { action: "etnia_async", text }
    API-->>App: 202 Accepted { conversation_id, message_id }
    API->>W: XADD stream:rt:ai (ai_job)
    W->>P: ai.response.started (seq=1)
    loop Fragmentos ordenados
        W->>P: ai.response.delta (seq=2..N)
        P-->>App: Concatena delta por response_id + seq
    end
    W->>API: Persiste resposta final
    W->>P: ai.response.completed (seq=N+1)
    P-->>App: Finaliza bolha da EtnIA
```

### 4.3 Chamada 1:1 (Sinalização via Pusher + Mídia via WebRTC/coturn)

```mermaid
sequenceDiagram
    participant A as App Chamador
    participant API as Casa Opy REST
    participant W as Worker calls (prioritário)
    participant P as Pusher Channels
    participant B as App Destinatário
    participant T as coturn (STUN/TURN)

    A->>API: GET /api/community?view=calls (obtém iceServers TURN HMAC)
    A->>API: POST /api/community { action: "call_start", toKey, kind, offer }
    API-->>A: 200 OK { call }
    A->>P: subscribe private-call.{callId}
    W->>P: private-user.B.calls -> call.incoming
    W->>P: private-call.{callId} -> call.ringing + call.signal.offer
    P-->>B: call.incoming
    B->>P: subscribe private-call.{callId}
    B->>API: POST /api/community { action: "call_accept", callId, answer }
    W->>P: private-call.{callId} -> call.accepted + call.signal.answer
    P-->>A: call.signal.answer
    A->>API: POST /api/community { action: "call_ice", callId, candidate }
    W->>P: private-call.{callId} -> call.signal.ice_candidate
    A<-->T: Fluxo de áudio/vídeo WebRTC (fora do Pusher)
    B<-->T: Fluxo de áudio/vídeo WebRTC (fora do Pusher)
```

---

## 5. Ciclo de Vida no Mobile (`AppState`), Reconexão e Logout

- **Deduplicação obrigatória:** guarde um cache LRU em memória com os últimos 1.000 `event_id` recebidos e descarte duplicatas antes de atualizar o estado local.
- **Ordenação:** para eventos com `seq` (como `ai.response.delta` e `message.created`), ignore eventos com `seq <= ultimoSeqProcessado`.
- **Revogação (`channel.access.revoked`):** ao receber este evento em `private-user.{userId}.chat`, chame imediatamente `pusher.unsubscribe({ channelName: payload.channel })` e atualize a tela.
- **Foreground / Background (`AppState`):**
  - Ao ir para `background` (após ~15 s): desassine canais temporários (`private-chat.*`, `private-ai-chat.*`) ou encerre o socket para economizar bateria, confiando em FCM/APNs.
  - Ao voltar para `active` (ou reconectar após queda de rede): reconecte o Pusher e execute uma resincronização REST única (`GET /api/community?view=notifications`, `?view=chat`, `?view=calls`) usando `If-None-Match` (`ETag`) para recuperar qualquer evento perdido durante a desconexão.
- **Logout limpo:** antes de remover o token local, chame `unsubscribe` em todos os canais, `pusher.disconnect()`, limpe o cache local de `event_id` e envie `POST /api/community { action: "logout" }`.

---

## 6. Push Nativo para App em Segundo Plano ou Encerrado (Obrigatório)

> [!IMPORTANT]
> **WebSocket sozinho não desperta aplicativos encerrados ou suspensos pelo sistema operacional (Android Doze / iOS Background Execution).**

Para entrega confiável fora de primeiro plano:
1. **Android:** configure **Firebase Cloud Messaging (FCM)** com mensagens de alta prioridade (`priority: "high"`) para notificações de chat, Maracá e sinalização de chamada recebida; integre com **ConnectionService / TelecomManager** para exibir a tela nativa de chamada recebida.
2. **iOS:** configure **APNs** para notificações gerais/chat e **PushKit (VoIP Push) + CallKit** para despertar o app e apresentar a tela nativa de chamada recebida na tela bloqueada.
3. **Deduplicação Push × WebSocket:** use `tag` / `call_id` / `message_id` para evitar exibir notificação duplicada quando o app já estiver em primeiro plano conectado ao Pusher.
