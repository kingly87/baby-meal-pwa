// Source-anchored 12–24 month home-meal references. No child-specific nutrition claim.
// Recipe quantities are source amounts, not a required amount for a child to finish.
const HK = 'https://www.fhs.gov.hk/sc_chi/health_info/child/14732.html';
const HPB = 'https://ch-api.healthhub.sg/api/public/content/4aadd001748343619287ec92b58fc9f5';
const NHS_PREP = 'https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/preparing-food-safely/';
const NHS_AVOID = 'https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-and-drinks-to-avoid/';
const common = {
  curated: true, stage: 'stage5', stageName: '1至2岁精选', age: '12–24个月参考',
  fruit: '', storage: '建议现做现吃', chewingLevel: 'advanced-chewing',
  fingerFood: false, freezable: false
};
const serving = '家长先确认各食材已耐受，按孩子咀嚼能力细切或压软；坐稳直立、全程看护，不另加盐糖。';
function item(number, recipe) {
  return {
    ...common,
    id: `stage5-curated-asian-${String(number).padStart(2, '0')}`,
    ...recipe,
    softnessTest: recipe.softnessTest + '。' + serving,
    substitutions: [],
    mealSlots: ['午餐', '晚餐']
  };
}
function hk(title, portion, adaptation) {
  return {
    title: '香港卫生署家庭健康服务《6–24个月婴幼儿：7日饮食全攻略》1至2岁食谱：' + title,
    url: HK,
    portion,
    adaptation: adaptation + '。食物质地与不加盐糖处理参考 NHS：' + NHS_PREP + '；' + NHS_AVOID
  };
}
function hpb(title, page, portion, adaptation) {
  return {
    title: '新加坡保健促进局 HealthHub《Early Childhood Nutrition: 12–24 months old》：' + title,
    url: HPB + '#page=' + page,
    portion,
    adaptation: adaptation + '。食物质地与不加盐糖处理参考 NHS：' + NHS_PREP + '；' + NHS_AVOID
  };
}

export const curatedAsian = [
  item(1, {
    name: '香菇豆腐蒸蛋配菜心软饭', group: '蛋', protein: '鸡蛋、豆腐', vegetable: '香菇、菜心', staple: '软饭',
    texture: '软饭配蒸蛋', cookingMethod: '隔水蒸',
    ingredients: [
      '鲜香菇 4 只（家庭蒸蛋原方）', '布包豆腐 1 砖（家庭蒸蛋原方）',
      '鸡蛋 2 只（家庭蒸蛋原方）', '水 半碗（家庭蒸蛋原方）', '植物油 2 茶匙（家庭蒸蛋原方）',
      '软饭 半碗（每幼儿参考份）', '菜心 2–4 汤匙（每幼儿参考份）'
    ],
    steps: [
      '洗净鲜香菇，焯水后切细；豆腐压成小软块。',
      '鸡蛋打散，与水、油、香菇和豆腐混合；隔水蒸约8–10分钟，检查中心也完全熟透，不足则续蒸。',
      '菜心煮软切碎，与软饭拌匀；从家庭蒸蛋取约四分之一份配饭，放温。'
    ],
    sizeGuide: '香菇较有韧性，选软的部分细剁，不留大片或硬梗；豆腐蒸蛋压散后配湿润软饭。',
    softnessTest: '检查蒸蛋凝固无生蛋液，香菇没有难嚼的大块，菜心软烂、米饭能轻易压散',
    allergens: ['蛋', '鸡蛋', '大豆', '豆腐'],
    source: hk('香菇豆腐蒸蛋（伴菜饭）', '蒸蛋为家庭四人配方，取约1/4份；另配幼儿份菜心和软饭。碗与汤匙遵照来源参考，按食欲增减，不要求吃完。', '遵照来源蒸制；将香菇进一步细剁并把鸡蛋彻底蒸熟')
  }),
  item(2, {
    name: '菠菜豆腐猪肉汤米线', group: '猪肉', protein: '猪肉、豆腐', vegetable: '菠菜', staple: '米线',
    texture: '清汤软米线', cookingMethod: '汤煮',
    ingredients: [
      '菠菜 半斤（香港原方单位，家庭四份）', '豆腐 1 砖（家庭四份）', '猪肉 2 两（香港原方单位，家庭四份）',
      '水 4 碗（家庭四份）', '植物油 2 茶匙（家庭四份）', '玉米淀粉 1 茶匙（家庭四份）',
      '米线 1 碗（煮熟后的体积，幼儿参考份；选仅米与水配料并核对过敏原）'
    ],
    steps: [
      '猪肉去皮、去骨和筋，切细，与淀粉及原方水中少量水拌开；菠菜洗净焯水沥干后切碎。',
      '将其余水、油、豆腐、菠菜与猪肉煮成清汤；肉末完全熟透、菜叶软烂。',
      '取汤中约四分之一的菜、肉和豆腐，再取一碗清汤加入煮软的米线，煮滚后剪短、压散，放温。'
    ],
    sizeGuide: '肉剁细、豆腐压软；米线剪成短段，若孩子吞咽较慢继续剪碎，避免长条成团。',
    softnessTest: '肉末不夹生、菜叶与豆腐轻压即散，米线软、不韧、不结团',
    allergens: ['大豆', '豆腐'],
    source: hk('菠菜豆腐猪肉汤米线', '原汤为家庭4份；幼儿取1/4份肉菜豆腐、约1碗汤、1碗已煮软米线。原方香港斤/两保留原单位，非大陆单位；不强求吃完。', '原家庭腌料有豉油和糖，汤加盐；本幼儿版删去豉油、糖、盐，以原用量淀粉与少量水拌细肉，选纯玉米淀粉及米线并核对配料表')
  }),
  item(3, {
    name: '虾仁西兰花软烩饭', group: '虾', protein: '虾仁', vegetable: '西兰花', staple: '软饭',
    texture: '湿润烩饭', cookingMethod: '炒后烩煮',
    ingredients: [
      '新鲜或冷冻虾仁 约12只（家庭四份）', '西兰花 2 个（家庭四份）',
      '植物油 2 茶匙（家庭四份）', '姜蓉 1 茶匙（家庭四份）', '水 少许（家庭四份）',
      '软饭 半碗（幼儿参考份）', '开水 2–3 汤匙（幼儿参考份，用于烩饭）'
    ],
    steps: [
      '虾仁剥净壳尾、去虾线，西兰花洗净焯水至能继续煮软。',
      '油、姜蓉与虾和西兰花烹煮，少许水帮助焖软；虾全熟、西兰花软透后取约四分之一份并细切。',
      '半碗软饭加入2–3汤匙开水，加热至柔软湿润，拌入细切虾和菜，煮热后放温。'
    ],
    sizeGuide: '不要提供整虾或大弹性虾块；虾剁碎，西兰花去硬梗、压散花球，米饭保持湿润。',
    softnessTest: '虾彻底熟透，西兰花一压即碎，饭能松散舀起而非粘成团',
    allergens: ['甲壳类', '虾', '虾仁'],
    source: hk('虾仁西兰花烩饭', '家庭炒虾与菜为4份，取约1/4份，加入幼儿份半碗软饭。食量由孩子决定。', '不使用原家庭版糖、豉油、生粉腌料或盐；保留其余量，虾与西兰花煮透后细剁，不保留整虾')
  }),
  item(4, {
    name: '南瓜汁三文鱼花菜贝壳粉', group: '鱼', protein: '三文鱼', vegetable: '南瓜、花菜', staple: '小麦贝壳意面',
    texture: '软意面配南瓜汁', cookingMethod: '蒸煮',
    ingredients: [
      '去皮去籽的南瓜 半碗', '花菜 2 朵', '三文鱼 2 片（约2汤匙）',
      '水 约2/3碗（调芡）及烹煮少量水', '玉米淀粉 1 茶匙',
      '煮熟的小麦贝壳意面 半至1碗（选仅小麦与水配料的产品，核对标签）', '植物油 半茶匙'
    ],
    steps: [
      '南瓜和花菜蒸软；南瓜压成泥、花菜去硬梗切碎。',
      '三文鱼彻底去皮去刺，蒸至完全熟透后用叉压碎并逐片检查鱼刺；贝壳意面煮至软烂。',
      '南瓜泥加少量水加热；淀粉与约2/3碗水拌匀，倒入南瓜泥持续搅拌煮熟成顺滑汁，加入植物油。',
      '软意面剪成孩子能处理的小软片，拌入南瓜汁、碎鱼、花菜，放温。'
    ],
    sizeGuide: '意面较大时剪开；鱼泥逐片去刺，花菜压散，南瓜汁不结成黏团。',
    softnessTest: '鱼无残余细刺且全熟，意面与花菜可用叉压开、酱汁湿润顺滑',
    allergens: ['鱼', '三文鱼', '小麦', '含麸质谷物'],
    source: hk('煎三文鱼南瓜汁椰菜花贝壳粉', '原方为幼儿餐参考量，实际按食欲供给。', '原方也建议蒸鱼代替煎鱼；本版采用蒸法，原有半茶匙油加进南瓜汁，原生粉选纯玉米淀粉，选仅小麦与水的意面并核对包装，省略可选柠檬汁')
  }),
  item(5, {
    name: '番茄杂豆螺丝粉', group: '豆类', protein: '鹰嘴豆、红腰豆', vegetable: '番茄、洋葱', staple: '小麦螺丝意面',
    texture: '碎软意面配番茄豆泥', cookingMethod: '烩煮',
    ingredients: [
      '罐头熟鹰嘴豆及红腰豆 共3汤匙（选无添加盐糖，核对标签，沥水冲洗）',
      '番茄 半个', '洋葱 2 汤匙（切细）', '熟小麦螺丝意面 1–1.5 碗（选仅小麦与水配料的产品）',
      '蒜蓉 半茶匙', '植物油 1 茶匙', '玉米淀粉 1 茶匙', '水 半碗'
    ],
    steps: [
      '熟意面剪成短段，再煮至软烂；番茄焯水、去皮并切碎。',
      '罐头熟豆沥水冲洗，再煮至十分柔软，逐粒压碎，去掉难嚼的皮，不留整豆。',
      '用油把蒜蓉、洋葱、番茄煮软，拌入豆泥；淀粉加半碗水调匀，煮入番茄豆泥至熟且湿润。',
      '拌入软意面，剪碎大段，放温供食。'
    ],
    sizeGuide: '任何豆都先压碎；豆皮韧则去皮；意面切成孩子能处理的短软小段，不结团。',
    softnessTest: '确认豆和蔬菜充分软化、面条轻易压开，挑除未压散的整豆',
    allergens: ['小麦', '含麸质谷物', '豆类', '鹰嘴豆', '红腰豆'],
    source: hk('番茄杂豆螺丝粉', '原方幼儿餐参考量，罐头豆与熟意面均按来源体积，不要求吃完。', '原方茄汁和糖为调味，本版省略二者，以原番茄、洋葱和水淀粉烩成汁；选无加盐糖的熟罐头豆及仅小麦与水意面，不能确认配料则先不选')
  }),
  item(6, {
    name: '菜心鸡肉豆腐米粉汤', group: '鸡肉', protein: '鸡肉、豆腐', vegetable: '菜心、胡萝卜、玉米', staple: '米粉',
    texture: '碎软汤粉', cookingMethod: '清汤煮',
    ingredients: [
      '豆腐 1 块（来源未标重量，选适合的豆腐块）', '菜心 25 克（原方可用菠菜）', '小胡萝卜 1/4 根',
      '玉米 1 汤匙', '已彻底蒸熟的鸡肉 2 汤匙（撕细）', '熟米粉 1 碗（选仅米与水配料并核对过敏原）', '清水（来源未定量）'
    ],
    steps: [
      '菜心去根洗净、焯水沥干后切碎；胡萝卜切薄小片，豆腐压成小软块，熟鸡肉去骨皮筋并剁细。',
      '水煮开后加胡萝卜、玉米、豆腐和鸡肉，煮5–10分钟再加菜心，继续煮至所有材料完全熟软。',
      '玉米逐粒压碎，不留硬皮或整粒；若压不软则不要提供该份。',
      '加入已煮软并剪短的米粉，再次煮滚，放温。'
    ],
    sizeGuide: '玉米必须去除坚硬部分并完全压碎；菜、鸡肉切细，米粉剪成能处理的短段；不提供整粒玉米。',
    softnessTest: '胡萝卜软烂、豆腐与玉米能压散、鸡肉无骨筋、粉条软短',
    allergens: ['大豆', '豆腐'],
    source: hpb('Vegetable chicken soup served with bee hoon/noodles', 16, '1份幼儿餐；原方豆腐块与水未定重量或体积，按食欲提供，未作任意换算。', '来源可选菠菜或菜心，本版选菜心；在原清汤流程保留原量并将整玉米彻底压碎，选择米粉核对配料，不添加有盐汤料')
  }),
  item(7, {
    name: '杂豆番茄牛肉末炖菜配饭', group: '牛肉', protein: '牛肉、鹰嘴豆、红腰豆', vegetable: '番茄、土豆、胡萝卜、豌豆、洋葱', staple: '软饭',
    texture: '软炖菜配饭', cookingMethod: '小火炖',
    ingredients: [
      '植物油 1 汤匙', '小洋葱 半个', '蒜末 半茶匙', '大土豆 半个', '胡萝卜 1.5 根',
      '罐头切碎番茄 200 克（选无添加盐糖）', '冷冻豌豆 100 克', '清水 175 毫升',
      '罐头熟鹰嘴豆和红腰豆 共200 克（选无添加盐糖，核对标签，沥水冲洗）',
      '牛肉末 100 克（来源可选多种肉，本版选牛肉）', '软饭 半碗（每幼儿参考份）'
    ],
    steps: [
      '将洋葱、蒜、去皮土豆和胡萝卜处理成短小薄片或碎粒，牛肉去筋剁细。',
      '油热后把洋葱与蒜炒软；其余材料加入锅中，煮开后小火炖约15分钟，直到肉末全熟、蔬菜软透。',
      '逐粒压碎豌豆、鹰嘴豆和红腰豆，去难嚼的皮；较大的土豆和胡萝卜压成小软块。',
      '按原方八份分取适合的一份炖菜，配半碗软饭，拌匀后放温。'
    ],
    sizeGuide: '不提供整豆、整粒豌豆或硬菜块，逐粒压开；肉末松散细软，米饭湿润不结团。',
    softnessTest: '牛肉末彻底熟透，所有豆与根菜轻压可散，挑除硬皮与筋',
    allergens: ['豆类', '鹰嘴豆', '红腰豆', '豌豆'],
    source: hpb('Mixed beans and vegetable stew served with bread or rice', 18, '炖菜原方8份幼儿参考量，饭每份半碗；仅提供孩子当下需要的量。', '原方肉类可选鸡、猪、牛或羊，本版选牛肉并配米饭；原方减盐减糖杂豆罐头改选无添加盐糖熟豆和番茄罐头，逐粒压碎豆类，不使用额外调味')
  })
];
