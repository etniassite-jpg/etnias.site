// Arquivos de uma publicação: anexo principal, documento e as fotos do carrossel (photos[0] é o próprio media).
export const ownMediaIds = p => p ? [p.media?.id, p.media?.posterId, p.file?.id, ...(p.photos || []).map(m => m.id)].filter(Boolean) : [];
// Fotos de uma lista de comentários (MEGA-UTAC3: cada comentário pode trazer media[]). Aceita o objeto {id,kind,name} e, por
// defensividade, a string crua com o id. Sem comentários (ou comentários sem foto) devolve [] — nunca lança.
export const commentMediaIds = comments => (Array.isArray(comments) ? comments : [])
  .flatMap(c => (Array.isArray(c?.media) ? c.media : []))
  .map(m => (typeof m === 'string' ? m : m?.id))
  .filter(Boolean);
// Tudo o que uma publicação usa: os arquivos dela, os da repostada e as fotos dos comentários dela. A publicação é a dona do
// ciclo de vida dos comentários (apagar o post apaga os comentários), logo as fotos de comentário também são mídia do post.
export const postMediaIds = p => p ? [...ownMediaIds(p), ...ownMediaIds(p.repostOf), ...commentMediaIds(p.comments)] : [];
// Ao apagar uma publicação: só os arquivos que nenhuma outra (repost ou comentário de outro post) ainda usa.
export const orphanMediaIds = (post, others) => post ? postMediaIds(post).filter(id => !(others || []).some(p => p !== post && postMediaIds(p).includes(id))) : [];
// Fotos de uma publicação com o objeto de mídia, para servir /api/media com nome e tipo.
const medias = p => [p.media, p.file, ...(p.photos || []), p.repostOf?.media, p.repostOf?.file, ...(p.repostOf?.photos || []), ...(p.comments || []).flatMap(c => (Array.isArray(c?.media) ? c.media : []))];
export const findPostMedia = (p, id) => medias(p).find(m => m?.id === id) || (medias(p).some(m => m?.posterId === id) ? { kind: 'image', name: 'capa' } : null);
