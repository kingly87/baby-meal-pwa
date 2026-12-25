// Device-local appearance preference; no business/backup-schema data.
export const APPEARANCE_STORAGE_KEY='xiaoxiaorizi.appearance.theme.v1';
export const APPEARANCE_THEMES=Object.freeze(['graphite','sage']);
export const DEFAULT_THEME='sage';
export function normalizeTheme(value){
  return APPEARANCE_THEMES.includes(value)?value:DEFAULT_THEME;
}

// Apply immediately, maintain session state when browser storage is unavailable,
// and replace the settings listener whenever that view is mounted again.
export function createAppearance({root=globalThis.document?.documentElement,storage}={}){
  let local=storage;
  if(local===undefined){try{local=globalThis.localStorage}catch{local=null}}
  let theme=DEFAULT_THEME;
  try{theme=normalizeTheme(local?.getItem(APPEARANCE_STORAGE_KEY))}catch{}
  let boundSelect=null;
  function apply(){if(root?.dataset)root.dataset.theme=theme}
  function setTheme(value){
    if(APPEARANCE_THEMES.includes(value)){
      theme=value; apply();
      try{local?.setItem(APPEARANCE_STORAGE_KEY,theme)}catch{}
    }
    if(boundSelect)boundSelect.value=theme;
    return theme;
  }
  function changeTheme(){if(boundSelect)setTheme(boundSelect.value)}
  function bind(select){
    if(select!==boundSelect){
      boundSelect?.removeEventListener('change',changeTheme);
      boundSelect=select??null;
      boundSelect?.addEventListener('change',changeTheme);
    }
    if(boundSelect)boundSelect.value=theme;
  }
  apply();
  return{getTheme:()=>theme,setTheme,bind};
}
