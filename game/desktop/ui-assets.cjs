const MOVE_ASSETS=['Charge','Bi','Def','Three','ThreeDef','BigBi','Reflect','SelfBi','Cloud','Bomb','Xiao','Pragon','PragonDef','Volvo','VolvoDef','RotateThree','XiaoBei','FlipVolvo','Shell','Absorb','NieXiang','NieXiangDef','JuYan','TianLiJun','ZhangXinWei','LiQiang','BombPragon','BombVolvo','BombFlipVolvo','FreeThree','FreeRotateThree','ZengYi','ZengRewardBigBi'];
const UI_ASSETS=Object.freeze({
  'assets/menu/hall.mp3':'audio/mpeg',
  'assets/menu/arena.mp3':'audio/mpeg',
  'index.html':'text/html; charset=utf-8',
  'renderer.js':'text/javascript',
  'style.css':'text/css',
  'welcome.css':'text/css',
  'assets/menu/welcome-card-back-v1.png':'image/png',
  'assets/menu/welcome-opening-v1.mp4':'video/mp4',
  'assets/menu/menu-environment.webp':'image/webp',
  'assets/menu/menu-character.png':'image/png',
  'assets/menu/menu-atmosphere.png':'image/png',
  'assets/battle/battle-table-v1.webp':'image/webp',
  'assets/battle/battle-arena-approach-v1.webp':'image/webp',
  ...Object.fromEntries(MOVE_ASSETS.map(name=>[`assets/moves/${name}.png`,'image/png'])),
  ...Object.fromEntries(MOVE_ASSETS.map(name=>[`assets/moves-classic/${name}.png`,'image/png'])),
  ...Object.fromEntries(MOVE_ASSETS.map(name=>[`assets/cards/${name}.webp`,'image/webp'])),
});

const resolveUiAsset=name=>Object.hasOwn(UI_ASSETS,name)
  ? {relativePath:name,contentType:UI_ASSETS[name]}
  : null;

module.exports={UI_ASSETS,resolveUiAsset};
