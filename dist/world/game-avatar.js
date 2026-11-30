import {prepareAtelier} from './character-atelier.js';
import {createAvatar} from './avatar.js';

const models = {
  deepseek:'https://www.aplaybox.com/details/model/cKiE6e1xO4MX',
  claude:'https://www.aplaybox.com/details/model/Ij2AigrRGB6n',
  gemini:'https://www.aplaybox.com/details/model/ZqfaqjvVGpQC',
  gpt:'https://www.aplaybox.com/details/model/0BBILN0j0TSH'
};

export async function loadGameAvatar(id,signal) {
  if (!Object.hasOwn(models,id)) {
    await prepareAtelier();
    signal?.throwIfAborted();
    return createAvatar(id);
  }
  const {loadExternalAvatar} = await import('./external-avatar.js');
  signal?.throwIfAborted();
  const url = new URL('../models/'+id+'.glb',import.meta.url);
  const avatar = await loadExternalAvatar({url:url.href,signal});
  avatar.source = models[id];
  avatar.author = id==='deepseek' ? '不想待在银河系' : 'Manny';
  return avatar;
}
