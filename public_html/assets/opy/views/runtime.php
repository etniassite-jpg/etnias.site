<?php
if (!Etnias_OpyEnabled()) { return; }
$opyItems = Etnias_OpyItems();
$opyConfig = Etnias_OpyConfig();
?>
<nav class="opy-bottom" aria-label="Navegação rápida">
    <a class="opy-nav-item" href="<?php echo Etnias_OpyEscape(Etnias_OpyUrl('home')); ?>" data-opy-feed aria-label="Início"><svg class="opy-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 10.6L12 3.5l8.5 7.1V20a1 1 0 0 1-1 1h-5v-6.2h-5V21h-5a1 1 0 0 1-1-1z" fill="currentColor"/></svg><span class="opy-sr-only">Início</span></a>
    <a class="opy-nav-item opy-create" href="<?php echo Etnias_OpyEscape(Etnias_OpyUrl('home')); ?>#opy-compose" data-opy-compose aria-label="Criar publicação"><svg class="opy-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg><span class="opy-sr-only">Criar</span></a>
    <a class="opy-nav-item opy-nav-etnia" href="<?php echo Etnias_OpyEscape(Etnias_OpyUrl('etnia')); ?>" data-opy-destination="etnia" aria-label="EtnIA"><svg class="opy-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.35 6.65L21 12l-6.65 2.35L12 21l-2.35-6.65L3 12l6.65-2.35z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span class="opy-sr-only">EtnIA</span></a>
</nav>
<dialog id="opy-menu" class="opy-dialog opy-drawer" aria-labelledby="opy-menu-title">
    <div class="opy-dialog-heading"><div><h2 id="opy-menu-title" class="opy-menu-logo"><img src="<?php echo Etnias_OpyEscape(Etnias_OpyAsset('etnias-logo.png')); ?>" alt="Etnias" width="150" height="40"></h2><p>Encontre seu caminho no Etnias.</p></div><button type="button" data-opy-close aria-label="Fechar Etnias"><?php echo Etnias_OpyIcon('close'); ?></button></div>
    <?php require __DIR__ . '/sidebar.php'; ?>
    <nav class="opy-create-links" aria-label="Criar">
        <p class="opy-create-title">Criar</p>
        <a class="opy-nav-item" href="<?php echo Etnias_OpyEscape(Etnias_OpyUrl('home')); ?>#criar"><?php echo Etnias_OpyIcon('postagem'); ?><span>Publicação</span></a>
        <a class="opy-nav-item" href="<?php echo Etnias_OpyEscape(Etnias_OpyUrl('home')); ?>#criar-story"><?php echo Etnias_OpyIcon('camera'); ?><span>Story</span></a>
        <a class="opy-nav-item" href="<?php echo Etnias_OpyEscape(Etnias_OpyUrl('suggested-groups')); ?>#criar"><?php echo Etnias_OpyIcon('grupos'); ?><span>Comunidade ou aldeia</span></a>
    </nav>
    <div class="opy-menu-foot">
        <button type="button" id="opy-theme-toggle" class="opy-theme-toggle" role="switch" aria-checked="false"><svg class="opy-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><svg class="opy-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span>Tema escuro</span></button>
        <div class="opy-tools-staff" data-opy-staff-links hidden></div>
    </div>
</dialog>
<dialog id="opy-interactivity" class="opy-dialog" aria-labelledby="opy-interactivity-title">
    <div class="opy-dialog-heading"><div><h2 id="opy-interactivity-title">Interatividade</h2><p>Outras formas de participar da aldeia.</p></div><button type="button" data-opy-close aria-label="Fechar Interatividade"><?php echo Etnias_OpyIcon('close'); ?></button></div>
    <div class="opy-experiences">
        <?php
        $opyModulesEnabled = !isset($wo['config']['opy_modules']) || (string) $wo['config']['opy_modules'] !== '0';
        $guardianUrl = Etnias_OpySafeUrl($opyConfig['guardian_url']);
        if ($guardianUrl === '' && $opyModulesEnabled) { $guardianUrl = Etnias_OpyUrl('guardiao'); }
        $photographersUrl = Etnias_OpySafeUrl($opyConfig['photographers_url']);
        if ($photographersUrl === '' && $opyModulesEnabled) { $photographersUrl = Etnias_OpyUrl('fotografos'); }
        $experiences = array(
            'guardiao' => array('label' => 'Guardião da Floresta', 'icon' => 'guardiao', 'url' => $guardianUrl, 'route' => 'guardiao', 'description' => 'O registro e acompanhamento de ocorrências territoriais e ambientais ainda não está disponível nesta atualização.'),
            'fotografos' => array('label' => 'Fotógrafos indígenas', 'icon' => 'fotografos', 'url' => $photographersUrl, 'route' => 'fotografos', 'description' => 'O espaço de fotógrafos, biografias e licenciamento de imagens ainda não está disponível nesta atualização.'),
            'biblioteca' => array('label' => 'Biblioteca', 'icon' => 'saberes', 'url' => '', 'route' => 'biblioteca', 'state' => 'Em breve', 'description' => 'A Biblioteca digital de acervos, publicações, cartilhas e saberes dos povos indígenas está em preparação e chega em breve.')
        );
        foreach ($experiences as $id => $item) { echo Etnias_OpyItem($id, $item); }
        ?>
    </div>
    <p class="opy-availability-note">Áreas marcadas como "Em breve" estão em preparação. Selecione para saber mais.</p>
</dialog>
<dialog id="opy-info" class="opy-dialog opy-info" aria-labelledby="opy-info-title" aria-describedby="opy-info-description">
    <div class="opy-dialog-heading"><h2 id="opy-info-title">Área do Etnias</h2><button type="button" data-opy-close aria-label="Fechar informação"><?php echo Etnias_OpyIcon('close'); ?></button></div>
    <p class="opy-info-state">Ainda não disponível</p><p id="opy-info-description"></p>
    <button type="button" class="opy-primary" data-opy-close>Entendi</button>
</dialog>
<p class="opy-sr-only" id="opy-status" role="status" aria-live="polite"></p>
<script src="<?php echo Etnias_OpyEscape(Etnias_OpyAsset('opy.js')); ?>" defer></script>
