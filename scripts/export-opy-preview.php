<?php
// Deliberate allowlist: no production initializer, SQL, credentials, vendor code or uploaded user media.
$root = dirname(__DIR__);
$project = $root . '/preview/dist';
$destination = $project . '/public';
$paths = array('home'=>'','entrar'=>'entrar','etnia'=>'etnia','iara'=>'iara','search'=>'search','conexao'=>'conexao','suggested-groups'=>'grupos','suggested-pages'=>'paginas','blogs'=>'blogs','products'=>'mercado','events'=>'eventos','movies'=>'filmes','jobs'=>'empregos','funding'=>'coletas','games'=>'jogos','terms'=>'sobre','messages'=>'chat','notifications'=>'notificacoes','account'=>'conta','profile'=>'perfil','admin'=>'admin','help'=>'sobre-a-previa','saved-posts'=>'salvos','albums'=>'albuns','memories'=>'recordacoes','joined_groups'=>'meus-grupos','liked-pages'=>'minhas-paginas','setting'=>'configuracoes','saberes'=>'saberes','guardiao'=>'guardiao','fotografos'=>'fotografos','musica'=>'musica','doar'=>'doar');
if (!is_dir($destination)) mkdir($destination, 0755, true);
function previewRewriteLink($match) {
    global $paths;
    $url = html_entity_decode($match[2], ENT_QUOTES, 'UTF-8');
    if (strpos($url, '/index.php?') !== 0) return $match[0];
    $parts = parse_url($url); parse_str($parts['query'], $params);
    if (!isset($params['link1'], $paths[$params['link1']])) throw new RuntimeException('Unmapped preview link');
    $path = '/' . $paths[$params['link1']];
    if ($path !== '/') $path .= '/';
    if (isset($params['query'])) $path .= '?query=' . rawurlencode($params['query']);
    if (isset($parts['fragment'])) $path .= '#' . $parts['fragment'];
    return $match[1] . '="' . htmlspecialchars($path, ENT_QUOTES, 'UTF-8') . '"';
}
foreach ($paths as $route => $path) {
    ob_start(); require $root . '/preview/page.php'; $html = ob_get_clean();
    $html = preg_replace_callback('/(href)="([^"]*)"/', 'previewRewriteLink', $html);
    $html = str_replace('action="/index.php"', 'action="/search/"', $html);
    $folder = $destination . ($path === '' ? '' : '/' . $path);
    if (!is_dir($folder)) mkdir($folder, 0755, true);
    file_put_contents($folder . '/index.html', $html);
}
// Páginas legais e de apoio (privacidade, termos, tela offline): rascunhos com aviso de revisão jurídica.
foreach (array('privacidade'=>'privacidade','termos'=>'termos','offline'=>'offline') as $legal => $folderName) {
    ob_start(); require $root . '/preview/legal.php'; $html = ob_get_clean();
    $folder = $destination . '/' . $folderName; if (!is_dir($folder)) mkdir($folder, 0755, true);
    file_put_contents($folder . '/index.html', $html);
}
foreach (array('opy.css','opy.js','etnias-logo.png','etnias-logo.png.webp','apple-touch-icon.png','apple-touch-icon.png.webp','icon-192.png','icon-512.png','opening-etnias.mp4','opening-etnias-mulher.mp4') as $file) {
    $folder = $destination . '/assets/opy'; if (!is_dir($folder)) mkdir($folder, 0755, true);
    copy($root . '/public_html/assets/opy/' . $file, $folder . '/' . $file);
}
$iconDest = $destination . '/assets/opy/icons';
if (!is_dir($iconDest)) mkdir($iconDest, 0755, true);
foreach (glob($root . '/public_html/assets/opy/icons/*.png') as $file) {
    $base = basename($file);
    if (strpos($base, 'cluster-') === 0) continue;
    copy($file, $iconDest . '/' . $base);
}
// UTAC 042.2 — os WebP negociados (irmão `<nome>.png.webp`, ver scripts/opy-preview-server.mjs) passam a viajar com o build: sem isto, um deploy limpo regride para PNG.
foreach (glob($root . '/public_html/assets/opy/icons/*.png.webp') as $file) {
    $base = basename($file);
    if (strpos($base, 'cluster-') === 0) continue;
    copy($file, $iconDest . '/' . $base);
}
$emogismoDest = $iconDest . '/emogismo';
if (!is_dir($emogismoDest)) mkdir($emogismoDest, 0755, true);
foreach (glob($root . '/public_html/assets/opy/icons/emogismo/*.png') as $file) {
    copy($file, $emogismoDest . '/' . basename($file));
}
if (is_dir($root . '/public_html/assets/opy/docs')) {
    $docsDest = $destination . '/assets/opy/docs';
    if (!is_dir($docsDest)) mkdir($docsDest, 0755, true);
    foreach (glob($root . '/public_html/assets/opy/docs/*.pdf') as $file) {
        copy($file, $docsDest . '/' . basename($file));
    }
}
// UTAC 042.1: o /entrar/ carrega o bundle de entrada (preview/entrar.js e preview/entrar.css, gerados por
// scripts/gerar-entrar-bundle.mjs e versionados) em vez do preview.js/preview.css inteiros. Sem eles a tela de login
// ficaria sem script e sem estilo: o build para aqui.
foreach (array('entrar.js','entrar.css') as $file) if (!is_file($root . '/preview/' . $file)) throw new RuntimeException('Missing preview/' . $file . ' (node scripts/gerar-entrar-bundle.mjs)');
foreach (array('preview.css','preview.js','jogos.css','jogos.js','entrar.css','entrar.js','realtime.js','video-uploader.js','payments-ui.js','shipping-ui.js','chat.js','calls.js','reuniao.css','reuniao.js','live.js','stories.js','share-card.js','translate-ui.js','creator.js','videos.js','theme.js','admin.js','admin-pages.js','admin-blogs.js','admin-communities.js','admin-events.js','admin-jobs.js','admin-coleta.js','admin-market.js','admin-momentos.js','admin-payments.js','admin-planos.js','admin-shipping.js','admin-guardiao.js','admin-fotografos.js','admin-org.js','admin-sounds.js','sounds.js','guardiao.js','biomas.js','guardiao-map.js','guardiao-boletim.js','guardiao-boletim-print.css','guardiao-br-geo.js','fotografos.js','admin.css','saberes.js','i18n.js','fase3.js','panels.js','pages.js','blogs.js','communities.js','conexao.js','gamificacao.js','market.js','events.js','jobs.js','coleta.js','emojis.json','/preview/','/assets/','ui.js','rum.js','tokens.css','components.css') as $file) copy($root . '/preview/' . $file, $destination . '/assets/' . $file);
if (is_file($root . '/preview/vendor/pusher.min.js')) {
    $vendorDest = $destination . '/assets/vendor';
    if (!is_dir($vendorDest)) mkdir($vendorDest, 0755, true);
    copy($root . '/preview/vendor/pusher.min.js', $vendorDest . '/pusher.min.js');
}
$folder = $destination . '/assets/i18n'; if (!is_dir($folder)) mkdir($folder, 0755, true);
foreach (glob($root . '/preview/i18n/*.json') as $file) if (basename($file) !== 'source.json') copy($file, $folder . '/' . basename($file));
$folder = $destination . '/assets/fonts'; if (!is_dir($folder)) mkdir($folder, 0755, true);
foreach (array('krub-400.ttf','krub-600.ttf','funnel-display-800.ttf','krub-400-latin.woff2','krub-400-latin-ext.woff2','krub-600-latin.woff2','krub-600-latin-ext.woff2','funnel-display-800-latin.woff2','funnel-display-800-latin-ext.woff2','krub-400-vietnamese.woff2','krub-600-vietnamese.woff2') as $font) {
    if (!is_file($root . '/preview/fonts/' . $font)) throw new RuntimeException('Missing bundled font');
    copy($root . '/preview/fonts/' . $font, $folder . '/' . $font);
}
copy($root . '/preview/fonts/OFL.txt', $folder . '/OFL.txt');
copy($root . '/preview/fonts/OFL-funnel-display.txt', $folder . '/OFL-funnel-display.txt');
file_put_contents($destination . '/robots.txt', "User-agent: *\nDisallow: /\n");
copy($root . '/preview/manifest.webmanifest', $destination . '/manifest.webmanifest');
copy($root . '/preview/sw.js', $destination . '/sw.js');
$turiwaraSrc = $root . '/games/turiawara';
if (is_dir($turiwaraSrc)) {
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($turiwaraSrc, RecursiveDirectoryIterator::SKIP_DOTS), RecursiveIteratorIterator::SELF_FIRST);
    foreach ($it as $item) {
        $rel = substr($item->getPathname(), strlen($turiwaraSrc) + 1);
        $target = $destination . '/jogos/turiawara/' . str_replace('\\', '/', $rel);
        if ($item->isDir()) { if (!is_dir($target)) mkdir($target, 0755, true); }
        else { $parent = dirname($target); if (!is_dir($parent)) mkdir($parent, 0755, true); copy($item->getPathname(), $target); }
    }
}
$config = array('framework'=>null,'outputDirectory'=>'public','buildCommand'=>null,'installCommand'=>'npm ci --ignore-scripts','regions'=>array('iad1'),'functions'=>array('api/*.js'=>array('maxDuration'=>30)),'cleanUrls'=>true,'trailingSlash'=>true,'rewrites'=>array(array('source'=>'/p/:id','destination'=>'/api/share?id=:id'),array('source'=>'/p/:id/','destination'=>'/api/share?id=:id')),'headers'=>array(
    array('source'=>'/manifest.webmanifest','headers'=>array(array('key'=>'Content-Type','value'=>'application/manifest+json'),array('key'=>'X-Robots-Tag','value'=>'noindex, nofollow'))),
    array('source'=>'/(.*)','headers'=>array(array('key'=>'X-Robots-Tag','value'=>'noindex, nofollow'),array('key'=>'X-Content-Type-Options','value'=>'nosniff'),array('key'=>'Strict-Transport-Security','value'=>'max-age=31536000; includeSubDomains'),array('key'=>'Permissions-Policy','value'=>'camera=(self), microphone=(self), geolocation=(self)'),array('key'=>'Referrer-Policy','value'=>'strict-origin-when-cross-origin'),array('key'=>'Content-Security-Policy','value'=>"default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'")))
));
file_put_contents($project . '/vercel.json', json_encode($config, JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES) . "\n");
file_put_contents($project . '/.vercelignore', ".vercel\n.env*\n.git*\n*.log\nnode_modules\n");
echo 'Exported ' . count($paths) . " static preview pages. No database or private media included.\n";

foreach (array('server','api','i18n') as $dir) {
    if (!is_dir($project.'/'.$dir)) mkdir($project.'/'.$dir,0755,true);
    foreach (glob($root.'/preview/'.$dir.'/*') as $file) {
        if (is_file($file)) copy($file,$project.'/'.$dir.'/'.basename($file));
        elseif (is_dir($file)) {
            $subDest = $project.'/'.$dir.'/'.basename($file);
            if (!is_dir($subDest)) mkdir($subDest, 0755, true);
            foreach (glob($file.'/*') as $subFile) if (is_file($subFile)) copy($subFile, $subDest.'/'.basename($subFile));
        }
    }
}
foreach (array('package.json','package-lock.json','public-posts.json') as $file) copy($root.'/preview/'.$file,$project.'/'.$file);
if (!is_file($root.'/preview/middleware.js')) throw new RuntimeException('Missing preview/middleware.js welcome gate');
copy($root.'/preview/middleware.js', $project.'/middleware.js');
// APK oficial de produção assinado (apps/mobile/scripts/build-android.sh). Nunca empacota app-debug.apk (versão de testes).
$apk=$root.'/apps/mobile/android/app/build/outputs/apk/release/app-release.apk'; if (is_file($apk)) { $folder=$destination.'/assets/app'; if (!is_dir($folder)) mkdir($folder,0755,true); copy($apk,$folder.'/etnias-android.apk'); }
// Busca: robots e sitemap só expõem a apresentação pública e páginas institucionais; a imagem de compartilhamento acompanha a página.
file_put_contents($destination . '/robots.txt', "User-agent: *\nAllow: /$\nAllow: /entrar/$\nAllow: /sitemap.xml\nAllow: /robots.txt\nAllow: /termos/\nAllow: /privacidade/\nAllow: /assets/\nAllow: /p/\nAllow: /api/share-image\nAllow: /manifest.webmanifest\nDisallow: /\n\nSitemap: https://etnias.site/sitemap.xml\n");
$today = gmdate('Y-m-d');
file_put_contents($destination . '/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>' . "\n" . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    . '<url><loc>https://etnias.site/</loc><lastmod>' . $today . '</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>'
    . '<url><loc>https://etnias.site/termos/</loc><lastmod>' . $today . '</lastmod><changefreq>monthly</changefreq><priority>0.4</priority></url>'
    . '<url><loc>https://etnias.site/privacidade/</loc><lastmod>' . $today . '</lastmod><changefreq>monthly</changefreq><priority>0.4</priority></url>'
    . '</urlset>' . "\n");
if (!is_file($root . '/preview/og-etnias.png')) throw new RuntimeException('Missing preview/og-etnias.png');
copy($root . '/preview/og-etnias.png', $destination . '/assets/og-etnias.png');
$avatars=$destination.'/assets/avatars'; if (!is_dir($avatars)) mkdir($avatars,0755,true); foreach(glob($root.'/preview/avatars/*') as $file) copy($file,$avatars.'/'.basename($file));
$archive=$destination.'/assets/archive'; if (!is_dir($archive)) mkdir($archive,0755,true); foreach(glob($root.'/preview/archive/*') as $file) copy($file,$archive.'/'.basename($file));

// Versão por conteúdo: ?v=<hash> nos arquivos JS/CSS das páginas. Muda sozinho quando o arquivo muda (cache de um ano sem risco de servir velho).
$hashOf = function ($url) use ($root, $destination) {
    $rel = ltrim($url, '/'); // assets/preview.js ou assets/opy/opy.css
    $file = $destination . '/' . $rel;
    return is_file($file) ? substr(md5_file($file), 0, 10) : null;
};
$it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($destination, FilesystemIterator::SKIP_DOTS));
foreach ($it as $f) {
    if (substr($f->getFilename(), -5) !== '.html') continue;
    $html = file_get_contents($f->getPathname());
    // UTAC 042.1 (R18-3): a versão manual também pode ter letras (ex. 20261205v3). Com [0-9.]+ o sufixo ficava colado ao hash
    // (?v=16a8416c3ev3) e o mesmo ficheiro ganhava duas URLs, uma por página: quem entrava baixava-o outra vez.
    $new = preg_replace_callback('#(/assets/[A-Za-z0-9._/-]+\.(?:js|css))\?v=[0-9A-Za-z.]+#', function ($m) use ($hashOf) { $h = $hashOf($m[1]); return $h ? $m[1] . '?v=' . $h : $m[0]; }, $html);
    if ($new !== $html) file_put_contents($f->getPathname(), $new);
}
