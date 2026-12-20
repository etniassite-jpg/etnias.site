<aside class="opy-sidebar" aria-label="Etnias">
    <?php echo Etnias_OpyNavigation(); ?>
    <a class="opy-nav-item" href="/admin/" data-opy-admin-link hidden<?php echo isset($wo['page']) && $wo['page']==='admin' ? ' aria-current="page"' : ''; ?>><?php echo Etnias_OpyIcon('maloca'); ?><span>Maloca dos Caciques</span></a>
    <a class="opy-nav-item" href="<?php echo Etnias_OpyEscape(Etnias_OpyUrl('saved-posts')); ?>"<?php echo isset($wo['page']) && $wo['page']==='saved-posts' ? ' aria-current="page"' : ''; ?>><?php echo Etnias_OpyIcon('save'); ?><span>Salvos</span></a>
    <button type="button" class="opy-nav-item opy-logout" data-opy-logout><?php echo Etnias_OpyIcon('logout'); ?><span>Sair</span></button>
    <p class="opy-sidebar-note">Pessoas, saberes e cultura<br>em conexão.</p>
</aside>
