<?php
$chatIcon = function ($name) {
    $own = array(
        'back' => '<path d="m15 4-8 8 8 8"/>',
        'phone' => '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
        'video' => '<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 10 6-4v12l-6-4"/>',
        'more' => '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
        'settings' => '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
        'send' => '<path d="M5.8 7.6Q17.2 6.8 16.4 18.2" stroke-width="2.3"/><path d="M5.8 7.6 16.4 18.2" stroke-width="1.45"/><path d="M7.4 16.6 17.6 6.4" stroke-width="1.75"/><path d="M19.9 4.1 15.2 5.4 18.6 8.8Z" fill="currentColor" stroke="none"/><path d="M7.8 16.2 7.8 13.7 4.5 17 6.1 17.9 7 19.5 10.3 16.2Z" fill="currentColor" stroke="none"/>',
        'image' => '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
        'camera' => '<path d="M8 6 10 3h4l2 3h5v15H3V6z"/><circle cx="12" cy="13" r="4"/>',
        'film' => '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><path d="m10 9.5 5 2.5-5 2.5z"/>',
        'file' => '<path d="M14 2H5v20h14V7zM14 2v5h5M8 12h8M8 16h6"/>',
        'microphone' => '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>',
        'smile' => '<circle cx="12" cy="12" r="9"/><path d="M8 9h.01M16 9h.01M7 14a5 5 0 0 0 10 0"/>',
        'edit' => '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
        'group' => '<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a5 5 0 0 1 10 0v2"/><circle cx="17" cy="8.5" r="2.5"/><path d="M16 14.5a4.5 4.5 0 0 1 5 4.5v1"/>',
        'headphones' => '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><rect x="3" y="15" width="4" height="6" rx="1.5"/><rect x="17" y="15" width="4" height="6" rx="1.5"/>',
        'search' => '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
        'close' => '<path d="m6 6 12 12M18 6 6 18"/>',
    );
    if (!isset($own[$name])) { return Etnias_OpyIcon($name); }
    return '<svg class="opy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' . $own[$name] . '</svg>';
};
?><section id="chat-workspace" class="chat-workspace" data-mobile-view="list" aria-labelledby="chat-title">
 <div class="chat-messenger">
  <aside class="chat-sidebar" aria-label="Conversas e pessoas">
   <header class="chat-title-row">
    <h1 id="chat-title">Mensagens</h1>
    <span class="chat-title-actions">
     <button id="chat-new" type="button" class="chat-quick-pill" aria-label="Nova conversa privada" title="Iniciar conversa privada"><?php echo $chatIcon('edit'); ?><span>Conversar</span></button>
     <button id="chat-new-group" type="button" class="chat-quick-pill is-group" aria-label="Criar grupo privado" title="Criar grupo privado"><?php echo $chatIcon('group'); ?><span>Grupo</span></button>
    </span>
   </header>
   <label for="chat-find" class="opy-sr-only">Buscar nas suas conversas</label>
   <div class="chat-search-pill"><?php echo $chatIcon('search'); ?><input type="search" id="chat-find" placeholder="Buscar nas conversas" maxlength="100"></div>
   <p class="chat-privacy">Só participantes leem as conversas. A plataforma guarda as mensagens, sem criptografia de ponta a ponta.</p>
   <div class="chat-tabs" role="group" aria-label="Caixas de mensagens">
    <button type="button" data-box="main" aria-pressed="true">Principal</button>
    <button type="button" data-box="groups" aria-pressed="false">Grupos <span id="chat-groups-count" class="chat-unread" hidden></span></button>
    <button type="button" data-box="requests" aria-pressed="false">Solicitações <span id="chat-requests-count" class="chat-unread" hidden></span></button>
   </div>
   <div id="chat-invitations"></div>
   <ul id="chat-list" class="chat-people"></ul>
   <label class="chat-archive-toggle"><input type="checkbox" id="chat-archives"> Mostrar arquivadas</label>
  </aside>
  <section class="chat-thread" aria-label="Conversa selecionada">
   <header class="chat-head">
    <button id="chat-back" type="button" class="chat-icon-btn chat-back-btn" aria-label="Voltar para as conversas"><?php echo $chatIcon('back'); ?></button>
    <button id="chat-info-toggle" type="button" class="chat-head-identity" aria-expanded="false" aria-controls="chat-context" hidden>
     <span id="chat-avatar" class="preview-avatar" aria-hidden="true">C</span>
     <span class="chat-head-copy"><span class="chat-head-name-row"><strong id="chat-name">Escolha uma conversa</strong><span id="chat-kind-badge" class="chat-kind-badge" hidden></span></span><small id="chat-subtitle">Encontre alguém pelo nome ou crie um grupo.</small></span>
    </button>
    <div class="chat-head-actions">
     <button id="chat-call-audio" type="button" class="chat-icon-btn chat-head-action" aria-label="Chamada de áudio" title="Chamada de áudio" hidden><?php echo $chatIcon('phone'); ?><span class="chat-head-action-lbl">Áudio</span></button>
     <button id="chat-call-video" type="button" class="chat-icon-btn chat-head-action" aria-label="Chamada de vídeo" title="Chamada de vídeo" hidden><?php echo $chatIcon('video'); ?><span class="chat-head-action-lbl">Vídeo</span></button>
     <button id="chat-options" type="button" class="chat-icon-btn chat-head-action" aria-label="Configurações da conversa" title="Configurações da conversa" aria-haspopup="menu" aria-expanded="false" aria-controls="chat-options-menu" hidden><?php echo $chatIcon('settings'); ?><span class="chat-head-action-lbl">Config.</span></button>
     <div id="chat-options-menu" class="chat-inline-menu" role="menu" aria-label="Configurações da conversa" hidden></div>
    </div>
   </header>
   <form id="chat-search-form" class="chat-search-bar" hidden><label for="chat-search" class="opy-sr-only">Buscar nesta conversa</label><input type="search" id="chat-search" maxlength="100" placeholder="Buscar nesta conversa"><button type="submit" class="preview-secondary">Buscar</button></form>
   <button type="button" id="chat-older" class="chat-older" hidden>Carregar mensagens anteriores</button>
   <div id="chat-log" role="log" aria-label="Mensagens" aria-live="polite" tabindex="0"><p class="chat-empty">Escolha uma pessoa para conversa privada ou crie um grupo.</p></div>
   <div id="chat-notice" class="chat-notice" hidden><p id="chat-notice-text"></p><div id="chat-notice-actions"></div></div>
   <p id="chat-status" role="status">Conectando…</p><div id="chat-retry"></div>
   <form id="chat-form" hidden>
    <div id="chat-reply"></div><div id="chat-attachment"></div>
    <progress id="chat-progress" max="100" value="0" aria-label="Enviando anexo" hidden></progress>
    <div id="chat-upload-progress" class="chat-upload-progress" hidden><div class="chat-upload-meta"><span id="chat-upload-label">Enviando…</span><strong id="chat-upload-pct">0%</strong></div><div class="chat-upload-track"><span id="chat-upload-bar"></span></div></div>
    <ul id="chat-mention-pop" class="chat-mention-pop" role="listbox" aria-label="Pessoas para mencionar" hidden></ul>
    <div id="chat-stickers-tray" class="chat-stickers-tray" hidden></div>
    <div id="chat-recording" class="chat-recording" hidden><span class="chat-rec-dot" aria-hidden="true"></span><span id="chat-rec-time" class="chat-rec-time" role="timer">0:00</span><span class="chat-rec-label">Gravando áudio…</span><button type="button" id="chat-rec-stop" class="chat-rec-stop">Usar áudio</button><button type="button" id="chat-rec-cancel" class="chat-rec-cancel">Cancelar</button></div>
    <div id="chat-main-toolbar" class="chat-main-toolbar" role="toolbar" aria-label="Ferramentas de envio do chat">
     <button type="button" id="chat-btn-camera" class="chat-tool-btn" data-tool="camera" aria-label="Abrir câmera" title="Abrir câmera"><?php echo $chatIcon('camera'); ?><span>Câmera</span></button>
     <button type="button" id="chat-btn-photo" class="chat-tool-btn" data-pick="photo" aria-label="Enviar foto" title="Enviar foto da galeria"><?php echo $chatIcon('image'); ?><span>Fotos</span></button>
     <button type="button" id="chat-btn-video" class="chat-tool-btn" data-pick="video" aria-label="Enviar vídeo" title="Enviar vídeo (até 2 GB)"><?php echo $chatIcon('film'); ?><span>Vídeos</span></button>
     <button type="button" id="chat-btn-file" class="chat-tool-btn" data-pick="document" aria-label="Enviar arquivo" title="Enviar documento (PDF, TXT, DOC, DOCX)"><?php echo $chatIcon('file'); ?><span>Arquivos</span></button>
     <button type="button" id="chat-btn-audio" class="chat-tool-btn" data-tool="voice" aria-label="Gravar áudio" title="Gravar e enviar mensagem de voz" aria-pressed="false"><?php echo $chatIcon('microphone'); ?><span>Áudio</span></button>
     <button type="button" id="chat-emoji" class="chat-tool-btn" aria-label="Figurinhas" title="Enviar figurinhas" aria-expanded="false" aria-controls="chat-stickers-tray"><?php echo $chatIcon('smile'); ?><span>Figurinhas</span></button>
    </div>
    <div class="chat-compose-row">

     <div class="chat-input-pill">
      <label for="chat-text" class="opy-sr-only">Sua mensagem</label><textarea id="chat-text" maxlength="2000" rows="1" placeholder="Escreva uma mensagem…" data-mentions autocomplete="off"></textarea>
      <button id="chat-voice" type="button" class="chat-mic" aria-label="Gravar áudio" title="Gravar áudio" aria-pressed="false"><?php echo $chatIcon('microphone'); ?></button>
     </div>
     <button id="chat-send" class="chat-send" type="submit" aria-label="Enviar"><?php echo $chatIcon('send'); ?></button>
    </div>
    <input id="chat-file" type="file" hidden>
   </form>
  </section>
  <aside id="chat-context" class="chat-context" aria-label="Informações da conversa" hidden></aside>
 </div>
 <dialog id="chat-camera-dialog" class="chat-camera-dialog" aria-labelledby="chat-camera-title">
  <header class="chat-dialog-head"><h2 id="chat-camera-title">Câmera do Chat</h2><button type="button" id="chat-cam-close" class="chat-icon-btn" aria-label="Fechar câmera"><?php echo $chatIcon('close'); ?></button></header>
  <div class="chat-cam-stage">
   <video id="chat-cam-preview" autoplay playsinline muted></video>
   <p id="chat-cam-timer" class="chat-cam-timer" hidden>● 00:00</p>
  </div>
  <p id="chat-cam-status" class="chat-hint" role="status"></p>
  <div class="chat-cam-actions">
   <button type="button" id="chat-cam-flip" class="preview-secondary">Virar câmera</button>
   <button type="button" id="chat-cam-snap" class="opy-primary">Tirar foto</button>
   <button type="button" id="chat-cam-rec" class="preview-secondary">Gravar vídeo</button>
   <button type="button" id="chat-cam-native" class="preview-secondary">Câmera nativa</button>
  </div>
 </dialog>
 <dialog id="chat-dialog" aria-labelledby="chat-dialog-title"><header class="chat-dialog-head"><h2 id="chat-dialog-title"></h2><form method="dialog"><button class="chat-icon-btn" aria-label="Fechar" title="Fechar"><?php echo $chatIcon('close'); ?></button></form></header><div id="chat-dialog-body"></div><p id="chat-dialog-error" class="chat-dialog-error" role="alert"></p></dialog>
</section>
