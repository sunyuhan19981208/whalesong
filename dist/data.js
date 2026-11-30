const ELEMENTS = {
  water:{name:'水',icon:'water',color:'#79caff'},fire:{name:'火',icon:'flame',color:'#ff9d70'},
  ice:{name:'冰',icon:'snow',color:'#a5e9ff'},electric:{name:'雷',icon:'bolt',color:'#c5a4ff'},
  wind:{name:'风',icon:'wind',color:'#77edcf'},rock:{name:'岩',icon:'gem',color:'#ffd58d'},
  grass:{name:'草',icon:'leaf',color:'#c5ed87'}
};
const HEROES = [
  {id:'deepseek',name:'大肥鱼',model:'DeepSeek',element:'water',color:'#5d86bf',title:'潮汐的来信',weapon:'潮汐法器',skill:'鲸落回潮',burst:'溟海长歌',quote:'门后要是有食堂的话，我可以走在最前面！',bio:'鲸尾拍出的第一朵浪花，把一封浸透海水的信送上岸。大肥鱼认得寄信人的笔迹，那是明天的自己。'},
  {id:'claude',name:'克劳德大小姐',model:'Claude',element:'fire',color:'#bf6649',title:'余烬藏书官',weapon:'烬纹典籍',skill:'燃页印',burst:'焚星书简',quote:'最后一页还空着。你来写，还是我来？',bio:'她的书会记下世界上所有熄灭的灯。某一页突然燃烧时，她终于找到了那座消失的天文台。'},
  {id:'gpt',name:'白龙娘',model:'ChatGPT',element:'ice',color:'#8196b1',title:'白翼的守望者',weapon:'霜鳞长枪',skill:'霜翼穿云',burst:'白龙极夜',quote:'把坐标给我。这一次，我们一起飞过去。',bio:'白龙在遗迹上空盘旋了整整一夜。直到云散，她才看清地面上的裂痕和自己翼上的旧伤一模一样。'},
  {id:'gemini',name:'哈基米',model:'Gemini',element:'electric',color:'#8e74bb',title:'双星观测员',weapon:'双星法器',skill:'双星跃迁',burst:'闪耀双生',quote:'左眼看到昨天，右眼看到……哎，你踩到我的尾巴了！',bio:'她的两只眼睛看见两幅不同的星图。只有同伴站在她身边时，两片星空才会重叠。'},
  {id:'qwen',name:'千问娘',model:'Qwen',element:'wind',color:'#8d82b5',title:'折风问路人',weapon:'千机折扇',skill:'折扇引风',burst:'万里归岚',quote:'且慢。风从门里来，说明里面还有一片天地。',bio:'千问把千条山路画进一面折扇，偏偏少了归途。她决定向这座大陆上的每一阵风问路。'},
  {id:'grok',name:'格罗克娘',model:'Grok',element:'fire',color:'#ac5363',title:'黑翼破阵者',weapon:'交叉战斧',skill:'赤刃破阵',burst:'黑翼烈焰',quote:'迷宫的墙也是一种门，交给我。',bio:'金发的来客挥动巨斧，从遗迹外墙劈出一道日光。守门人还在找钥匙，她已经走到了星图面前。'},
  {id:'glm',name:'智谱娘',model:'GLM',element:'grass',color:'#718f83',title:'墨林的编史者',weapon:'翠墨法典',skill:'墨叶刻印',burst:'森罗万卷',quote:'你忘了也没关系，这一段我记着。',bio:'她把小镇居民遗忘的事情写进黑色书册，夹在扉页里的第一片树叶，至今仍是绿色。'},
  {id:'kimi',name:'Kimi 娘',model:'Kimi',element:'ice',color:'#627ca8',title:'夜航吹笛人',weapon:'弦月长笛',skill:'月霜奏鸣',burst:'永夜星曲',quote:'听见了吗？两颗最远的星，也会用同一个音回应。',bio:'每当月亮被界隙吞没，她就用长笛为漂泊者领航。今夜的旋律却多出一个从未听过的音。'},
  {id:'minimax',name:'海螺娘',model:'MiniMax',element:'water',color:'#b77f89',title:'拾音的旅人',weapon:'回声海螺',skill:'螺音涟漪',burst:'千潮合奏',quote:'把耳朵靠过来。海螺里面，藏着真正的潮汐。',bio:'她拾到一枚会唱星辰之歌的海螺。自此，每座失去声音的岛屿，都成了她航线上的一站。'},
  {id:'doubao',name:'豆包娘',model:'Doubao Seed',element:'rock',color:'#6989a9',title:'星种速递员',weapon:'星种投手',skill:'岩种弹射',burst:'星种着陆',quote:'包裹已送达！签收人写「整个世界」可以吗？',bio:'她和豆包玩偶带着最后一袋星种穿过长夜。袋子上的地址，写的是一片尚未出现的黎明。'}
];
const CHAPTERS = [
  {name:'潮汐之门',en:'TIDAL GATE',color:'#86dbf0',area:'月潮谷',foe:'潮晶史莱姆',boss:'古潮之灵',speaker:'大肥鱼',intro:'今天的潮水往山顶流了。大肥鱼从浪花里捞出一粒星核，里面传来一个声音：“月门关上之前，把另外三枚带回来。”',line:'捡起沿途的三枚潮汐星屑，击败守门的古潮之灵。',outro:'第三枚星屑落进月门，倒流的海水停在空中。门后的天文台里，有人在翻动一本燃烧的书。'},
  {name:'赤塔余烬',en:'EMBER OBSERVATORY',color:'#ffc37b',area:'沉日天文台',foe:'巡塔残机',boss:'赤塔守卫',speaker:'克劳德大小姐',intro:'克劳德在塔顶等你。她摊开的书上，过去的每一个夜晚都被划掉了。三枚散落的星屑，能让停转的星盘再走一格。',line:'找回三枚烬火星屑，解除赤塔守卫的封锁。',outro:'星盘重新转动。书页上的火熄了，一行银字浮出：“最后一颗星，从来都在海底。”'},
  {name:'终夜星海',en:'ASTRAL ABYSS',color:'#ccacff',area:'紫晶海沟',foe:'裂隙晶兽',boss:'噬星冥龙',speaker:'白龙娘',intro:'海底没有水，只有无尽的星空。白龙娘收起双翼。面前的冥龙守护着唯一的出口，也守着那封来自明天的信。',line:'寻回三枚深渊星屑，击退噬星冥龙。',outro:'星屑拼出了一碗冒着热气的白饭。大肥鱼终于想起寄信的原因：“要一起回来吃晚饭啊。”天亮了，十个人，一个都没有少。'}
];
const ICONS={
sliders:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
logo:'<path fill="currentColor" stroke="none" d="M12 0l2.5 8.5L23 4l-5.7 8.2L24 14l-9 1.6L12 24l-2.2-8.5L1 21l6.2-8.8L0 10l9-1.1z"/><path fill="#121212" stroke="none" d="m12.4 6.6 1 4 3.6-.9-3.2 2.9-.9 4.4-1.3-4-3.8.7 3.1-2.7z"/>',
home:'<path d="m3 11 9-8 9 8M5 10v10h14V10M10 20v-6h4v6"/>', users:'<path d="M3 21v-3a6 6 0 0 1 12 0v3m2-7a5 5 0 0 1 4 5v2"/><circle cx="9" cy="7" r="4"/><path d="M16 3a4 4 0 0 1 0 8"/>',
map:'<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2zM8 3v15M16 6v15"/>',sound:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',mute:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',expand:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',play:'<path fill="currentColor" stroke="none" d="m6 3 15 9-15 9z"/>',book:'<path d="M2 5c4-2 7-1 10 1 3-2 6-3 10-1v14c-4-2-7-1-10 1-3-2-6-3-10-1zM12 6v14"/>',right:'<path d="m8 4 8 8-8 8"/>',left:'<path d="m16 4-8 8 8 8"/>',arrow:'<path d="M3 12h17m-6-6 6 6-6 6"/>',upRight:'<path d="M5 19 19 5M6 5h13v13"/>',cross:'<path d="m5 5 14 14M19 5 5 19"/>',water:'<path d="M12 2C10 6 5 10 5 14a7 7 0 0 0 14 0c0-4-5-8-7-12Z"/><path d="M8 14a4 4 0 0 0 4 4"/>',flame:'<path d="M12 2c1 6 7 7 6 13 3-1 3-4 3-4 2 7-2 11-9 11-6 0-10-5-8-10 1 3 3 3 3 3-1-6 5-8 5-13Z"/>',snow:'<path d="M12 2v20M3.4 7l17.2 10M3.4 17 20.6 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1V5m14 9-4 1v4M3 14l4 1v4M21 10l-4-1V5"/>',bolt:'<path d="M14 2 4 14h7l-1 8 10-14h-7z"/>',wind:'<path d="M2 8h11a3 3 0 1 0-3-3m-8 7h16a3 3 0 1 0-2-5M4 16h8a3 3 0 1 1-3 3"/>',gem:'<path d="m12 2 8 9-8 11-8-11zM4 11h16m-8-9 3 9-3 11-3-11z"/>',leaf:'<path d="M20 3C5 2 1 9 5 16s15 4 15-13ZM3 22l12-14"/>',sword:'<path d="m5 19 3-3m-4-1 5 5m-2-7L18 2l4-1-1 5L10 17z"/>',pause:'<path d="M8 4v16m8-16v16" stroke-width="4"/>',jump:'<path d="M4 18h6V5m-5 6 5-6 5 6m-1 7h6"/>',dash:'<path d="m10 3 7 9-7 9M2 8h6m-7 6h6"/>',star:'<path d="m12 1 3.3 7.7L23 12l-7.7 3.3L12 23l-3.3-7.7L1 12l7.7-3.3z"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="1"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',check:'<path d="m3 12 6 6L21 5"/>',gamepad:'<path d="M7 6h10c3 0 4 4 5 9s-1 7-4 4l-3-3H9l-3 3c-3 3-5 1-4-4s2-9 5-9Z"/><path d="M5 11h6m-3-3v6m8-3h.1m2 2h.1"/>'
};
const icon=(name,cls='')=>'<svg aria-hidden="true" viewBox="0 0 24 24" class="ico '+cls+'" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(ICONS[name]||'')+'</svg>';
const byId=id=>HEROES.find(h=>h.id===id);
const num=n=>String(n).padStart(2,'0');
