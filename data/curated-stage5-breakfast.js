// Independent stage5 additions; never modify the legacy catalog or recipe IDs.
// Source portions are reference preparations, not prescribed individual intake.
// Safety reference (NHS Best Start in Life):
// https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/preparing-food-safely/
// https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-and-drinks-to-avoid/
// https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-allergies/
// No added salt/sugar, all eggs fully cooked; pasteurized dairy only.
// Chinese cooking instructions are independently rewritten, with adjustments identified.

const NHS = 'https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/';
const FHS = 'https://www.fhs.gov.hk/english/health_info/child/14732.html';
const HPB = 'https://www.healthhub.sg/well-being-and-lifestyle/food-diet-and-nutrition/meal-ideas-month-12';
const UNICEF = 'https://www.unicef.org/india/stories/3-breakfast-ideas-kids-and-parents-will-love';

const ageAdjustment = '仅使用孩子已经尝试并耐受的食材；按实际咀嚼能力调整大小和质地，分量随食欲，不要求吃完。过敏原标注不代表完整检测；还须核对具体包装的配料及交叉接触提示，涉及忌口或无法确认的原料先不使用。';
const seated = '进食时坐稳、保持清醒，由成人全程看护。';
const breakfast = (number, recipe) => ({
  id: 'stage5-curated-breakfast-' + String(number).padStart(2, '0'),
  curated: true,
  stage: 'stage5',
  stageName: '1至2岁精选',
  age: '12–24个月参考',
  storage: '建议现做现吃',
  chewingLevel: 'advanced-chewing',
  freezable: false,
  substitutions: [],
  mealSlots: ['早餐'],
  ...recipe,
  sizeGuide: recipe.sizeGuide + seated,
  source: { ...recipe.source, adaptation: recipe.source.adaptation + ageAdjustment }
});

export const curatedBreakfast = [
  breakfast(1, {
    name: '香蕉蓝莓牛奶燕麦粥',
    group: '奶类',
    protein: '牛奶',
    vegetable: '',
    fruit: '香蕉、蓝莓',
    staple: '燕麦粥',
    texture: '软稠粥',
    cookingMethod: '小火煮软',
    ingredients: [
      '原味无添加糖燕麦片 20g（原文2汤匙）',
      '巴氏杀菌全脂牛奶 120ml',
      '小香蕉 1/2根',
      '冷冻蓝莓 10g',
      '巴氏杀菌原味无糖全脂酸奶 1茶匙'
    ],
    steps: [
      '燕麦片与牛奶一同加热，不断搅拌。煮稠后转小火再煮约2–3分钟，直至燕麦软透。',
      '把蓝莓加入锅中彻底加热煮软，逐颗压破后拌匀；粥太稠时可少量加牛奶继续煮。',
      '香蕉去皮后用叉压软。粥放至适口温度，拌入香蕉泥及酸奶。不加盐、糖。'
    ],
    fingerFood: false,
    sizeGuide: '蓝莓全部压破，不留整颗；香蕉压软，燕麦无硬粒。',
    softnessTest: '燕麦和莓果用叉子轻压能散开，粥湿润、可吞咽，不黏成团。',
    allergens: ['牛奶','奶','乳制品','燕麦','含麸质谷物（燕麦产品按标签核对）'],
    source: {
      title: 'NHS Best Start in Life：Banana and berry porridge（12个月及以上）',
      url: NHS + 'banana-and-berry-porridge/',
      portion: '原食谱1份，燕麦20g、牛奶120ml、香蕉半根、冷冻莓果10g及酸奶1茶匙；实际供给量按食欲调整。',
      adaptation: '原材料表为冷冻莓果、做法指定蓝莓，本版选蓝莓。把原香蕉条改为压软，把蓝莓彻底加热并压破；明确使用巴氏杀菌全脂乳品。'
    }
  }),

  breakfast(2, {
    name: '甜玉米蛋花软米粥',
    group: '蛋',
    protein: '鸡蛋',
    vegetable: '甜玉米',
    fruit: '',
    staple: '大米粥',
    texture: '软烂米粥与细蛋花',
    cookingMethod: '煮粥、玉米煮软打泥、煮熟蛋花',
    ingredients: [
      '大米（原菜单未列分量）',
      '鲜甜玉米（原菜单未列分量）',
      '鸡蛋（原菜单未列分量）',
      '清水（制粥用，原菜单未列分量）'
    ],
    steps: [
      '大米洗净，以清水煮成软烂的米粥。',
      '甜玉米煮软后打成细泥或过筛去硬皮，拌入粥中继续煮透。',
      '鸡蛋打匀后慢慢加入沸粥，搅开成细蛋花，再煮到全部凝固、无生蛋液；放温后食用，不加盐、糖或调味料。'
    ],
    fingerFood: false,
    sizeGuide: '甜玉米压成细泥并去硬皮，不提供整粒圆玉米；蛋花细碎。',
    softnessTest: '米粒和玉米泥用叉轻压即散，蛋花完全熟透且软嫩。',
    allergens: ['鸡蛋','蛋'],
    source: {
      title: '香港卫生署家庭健康服务：6至24个月婴幼儿7日饮食全攻略（1至2岁星期三早餐：蛋花粟米粥）',
      url: FHS,
      portion: '1至2岁周餐单中的早餐示例；原文未列这道粥的食材分量或独立食谱，不自行设定克数。',
      adaptation: '依据明确菜单名称提供家庭基本制备说明：以清水煮软米粥，甜玉米煮透打泥去硬皮，鸡蛋彻底煮熟。不是官方逐步配方。'
    }
  }),

  breakfast(3, {
    name: '红豆泥全麦软煎饼',
    group: '豆类',
    protein: '红豆、鸡蛋、奶',
    vegetable: '',
    fruit: '',
    staple: '全麦软饼',
    texture: '柔软薄饼配细豆泥',
    cookingMethod: '薄油慢煎至饼芯熟透',
    ingredients: [
      '全麦面粉 120g（原方批量）',
      '食用泡打粉 1/2茶匙（原方批量）',
      '鸡蛋 2个（原方批量）',
      '母乳或按包装冲调的适龄配方奶 200g（原方批量）',
      '植物油 2汤匙（原方整批煎制用，薄涂锅即可）',
      '无加糖红豆泥（原早餐搭配未列分量）',
      '母乳或按包装冲调的适龄配方奶（调豆泥，原搭配未列分量）'
    ],
    steps: [
      '红豆彻底煮软后压成细泥，必要时去皮过筛；加少量对应奶种调成湿润细泥，不加糖、不留整豆。',
      '将鸡蛋与200g奶拌匀，再加入全麦面粉和原方数量的泡打粉，拌至没有干粉。',
      '锅面薄刷植物油，舀少量面糊摊成薄软饼，两面慢煎至中心完全熟透、没有生蛋和湿生面糊；不要煎硬或做成硬脆边。',
      '放至温热后切成细条或小片，薄薄搭配红豆泥供食，不把豆泥堆成黏团。'
    ],
    fingerFood: true,
    sizeGuide: '软饼切细条或适龄小片；红豆全部煮软压泥，去硬豆皮或过筛，不给整粒豆。',
    softnessTest: '软饼中心熟透，手指轻压可碎，不干硬、不黏成团；红豆泥湿润细滑。',
    allergens: ['鸡蛋','蛋','小麦','含麸质谷物','奶','牛奶（乳基配方时）','乳制品（乳基配方时）','大豆（按具体配方奶配料表核对）'],
    source: {
      title: '新加坡 HealthHub / Health Promotion Board：Meal Ideas: Month 12（全麦煎饼配无糖红豆泥）',
      url: HPB,
      portion: '原煎饼为批量配方，未标明产出份数；红豆泥及调泥奶的分量也未列。所列批量原料不是一名幼儿的一餐摄入量，可由家人共享，给孩子少量软片。',
      adaptation: '保留原方奶、蛋、全麦粉和泡打粉用量及无糖红豆泥搭配。明确泡打粉只按原方数量，不额外调盐糖；原方2汤匙油为整批煎制用，不要求全部加入或食用；每片饼芯完全煎熟，红豆打泥去硬皮，奶种按既往耐受确认；若使用配方奶，按包装说明正确冲调，并逐项核对配料表是否含牛奶、大豆或其他宝宝忌口成分，不因本食谱擅自改变奶种。'
    }
  }),

  breakfast(4, {
    name: '草莓牛奶泡软玉米片',
    group: '奶类',
    protein: '牛奶',
    vegetable: '',
    fruit: '草莓',
    staple: '玉米谷物片',
    texture: '浸透软化的谷物片与果泥',
    cookingMethod: '牛奶浸软、草莓压泥',
    ingredients: [
      '原味低糖低钠玉米片 1/2碗（官方示例中碗约250–300ml）',
      '巴氏杀菌全脂牛奶 120ml',
      '草莓 2颗'
    ],
    steps: [
      '先核对玉米片配料和营养标签，选原味、无额外添加糖、低钠的产品；如果含孩子忌口成分或配料不清楚，不使用。',
      '将牛奶与玉米片混合，等所有谷物片吸足奶液变软，再用勺子轻压，确保不存在干硬片。',
      '草莓洗净去蒂，较硬的先蒸软，再纵切并细压成泥，拌入软化的谷物片。温度适口后供食，不加糖。'
    ],
    fingerFood: false,
    sizeGuide: '谷物片要浸透软化，草莓细压成软碎泥，不给整颗果实或干硬片。',
    softnessTest: '勺背能轻松压碎浸软的谷物片与果泥，没有硬片或整圆果。',
    allergens: ['牛奶','奶','乳制品','含麸质谷物（谷物片配方按包装核对）','小麦（谷物片配方按包装核对）','大麦（谷物片配方按包装核对）'],
    source: {
      title: '香港卫生署家庭健康服务：6至24个月婴幼儿7日饮食全攻略（1至2岁示例与星期二早餐）',
      url: FHS,
      portion: '1至2岁一日示例为半碗谷物片、120ml奶及2颗草莓；中碗约250–300ml，是参考组合，不要求吃完。',
      adaptation: '采用原英文示例的玉米片；按该指南低糖低钠谷物早餐提示核对包装，未确认配料不使用；谷物片浸透软化、草莓去蒂细压。玉米片产品可能含麦芽等成分，需按实际包装核查小麦、大麦及其他过敏原。'
    }
  }),

  breakfast(5, {
    name: '蘑菇烤蛋杯配番茄吐司',
    group: '蛋',
    protein: '鸡蛋',
    vegetable: '蘑菇、小番茄',
    fruit: '',
    staple: '蛋杯配全麦吐司',
    texture: '全熟软蛋杯、软番茄与轻烤面包条',
    cookingMethod: '烤箱烤制蛋杯、煮软番茄、轻烤吐司',
    ingredients: [
      '中等鸡蛋 5个（蛋杯整批）',
      '鲜蘑菇 4–5个（蛋杯整批）',
      '鲜欧芹 5g（约1汤匙，蛋杯整批）',
      '小番茄 4–5个（每份配菜）',
      '低钠无添加糖全麦面包 1片（中等，每份）',
      '低钠无加糖植物油抹酱 1茶匙（每份）',
      '清水 2汤匙（煮番茄，依源做法）'
    ],
    steps: [
      '烤箱预热至180℃。蘑菇和欧芹洗净切得很细，鸡蛋打散后拌蘑菇，均匀倒入8个防粘小模。',
      '撒欧芹，约烤10–15分钟，并按实际烤箱情况延长至所有蛋杯中心完全熟透、无流动蛋液；不能只以表面颜色判断。',
      '小番茄纵切成四小块，用原方清水小火煮至软烂，压碎；厚皮去除。',
      '全麦面包轻烤、薄抹已核实成分的低钠无加糖植物油抹酱，切细条。按原方每份配2个蛋杯；蛋杯放温后切成软片，孩子可按食量取用。'
    ],
    fingerFood: true,
    sizeGuide: '蛋杯切软片而非整块，蘑菇切细并熟透，小番茄纵切压碎去厚皮，吐司切细条。',
    softnessTest: '蛋杯中心全凝固且可轻压碎，番茄软烂；吐司不过硬、不黏成团。',
    allergens: ['鸡蛋','蛋','小麦','含麸质谷物'],
    source: {
      title: 'NHS Best Start in Life：Egg cups on toast（12个月及以上）',
      url: NHS + 'egg-cups-and-toast/',
      portion: '原方蛋杯整批4份：5个鸡蛋做8个蛋杯，每份2个；番茄、全麦面包和抹酱原方注明每份用量。实际供给随食欲，其余可由家人同餐分享。',
      adaptation: '保留原方蛋杯批量与配菜单份的区别。蛋杯中心必须完全熟透，蘑菇切细，番茄软化压碎。面包及低钠抹酱按产品实际配料核查牛奶、蛋、大豆等其他过敏原，未确认不使用。'
    }
  }),

  breakfast(6, {
    name: '香蕉肉桂全麦吐司条',
    group: '谷物',
    protein: '',
    vegetable: '',
    fruit: '香蕉',
    staple: '全麦吐司',
    texture: '轻烤面包细条与软香蕉泥',
    cookingMethod: '轻烤吐司、香蕉压泥',
    ingredients: [
      '低钠无添加糖全麦面包 1片（中等，30g）',
      '低钠无加糖植物油抹酱 1茶匙（4g）',
      '小香蕉 1/2根',
      '肉桂粉 1小撮'
    ],
    steps: [
      '全麦面包轻烤至表面定型，不烤硬。选配料已核对的低钠无加糖产品。',
      '小香蕉去皮压成软泥，植物油抹酱薄薄抹开。将吐司切成细条，香蕉泥薄薄铺在表面或另外用勺供食。',
      '按原方浅撒一小撮肉桂粉，拌入湿润香蕉泥；不额外加糖或盐。'
    ],
    fingerFood: true,
    sizeGuide: '全麦吐司轻烤后切细条，香蕉泥薄铺或用勺单独供食，不做硬脆片或黏团。',
    softnessTest: '吐司不干硬、不结黏团，香蕉泥可轻松压散，肉桂不以干粉成堆提供。',
    allergens: ['小麦','含麸质谷物'],
    source: {
      title: 'NHS Best Start in Life：Cinnamon and banana toast（12个月及以上）',
      url: NHS + 'cinnamon-and-banana-toast/',
      portion: '原食谱1份，面包30g、抹酱4g、半根小香蕉及一小撮肉桂；此组合为早餐参考，可与当天其他食物和奶类搭配。',
      adaptation: '原方香蕉可压泥或切片，本版使用软泥；吐司轻烤、抹酱薄铺，肉桂混入湿润食物。面包和抹酱按包装核查是否含奶、蛋、大豆等其他过敏原，未确认不使用。'
    }
  }),

  breakfast(7, {
    name: '番茄全熟炒蛋配全麦薄饼',
    group: '蛋',
    protein: '鸡蛋',
    vegetable: '番茄',
    fruit: '',
    staple: '全麦薄饼',
    texture: '湿润全熟蛋碎与柔软薄饼',
    cookingMethod: '小火炒熟番茄与鸡蛋',
    ingredients: [
      '无盐巴氏杀菌黄油 7g（原方约半汤匙，整批）',
      '小个普通番茄 4个或大番茄 2个（整批，切细）',
      '鸡蛋 4个（整批）',
      '无加糖低钠全麦薄饼（原方可配，未列分量）'
    ],
    steps: [
      '普通番茄洗净、切细，较硬的皮去除；将无盐黄油在锅中化开，放番茄煮约5–7分钟，使其完全软烂。',
      '鸡蛋打匀，转小火倒入锅中，不断翻拌至细碎软嫩并完全熟透，没有生蛋或流动蛋液。原方可加香草，本版省略，不加盐糖。',
      '将全麦薄饼加热至柔软，切细条配蛋。把整批炒蛋按原文幼儿建议少量分出，其余由家人共享。'
    ],
    fingerFood: true,
    sizeGuide: '番茄和熟蛋切细碎，薄饼温热柔软后切细条，不给硬脆饼、黏成团的面饼或整颗小番茄。',
    softnessTest: '番茄软烂、蛋全熟且湿润能压散，薄饼柔软而非硬脆或黏团。',
    allergens: ['鸡蛋','蛋','牛奶','奶','乳制品','小麦','含麸质谷物'],
    source: {
      title: 'UNICEF：3 breakfast ideas kids (and parents) will love — Tomato scrambled eggs（12个月及以上）',
      url: UNICEF,
      portion: '原方炒蛋整批为2名成人份，原作者建议幼儿约半至1个鸡蛋的份量，给孩子约1/8–1/4批炒蛋按食欲调整；可配吐司或薄饼但原文未列饼的分量。',
      adaptation: '在原方吐司或薄饼的选项中选全麦薄饼，省略可选香草；选无盐巴氏杀菌黄油，把原文可较湿的炒蛋改为全熟，番茄煮软去厚皮，饼切细条。薄饼另按包装确认忌口成分。'
    }
  }),

  breakfast(8, {
    name: '蒸软苹果奶酪全麦夹面包',
    group: '奶类',
    protein: '奶酪',
    vegetable: '',
    fruit: '苹果',
    staple: '全麦夹面包',
    texture: '软苹果薄层、刨碎奶酪与轻烤面包',
    cookingMethod: '蒸软苹果、轻烤夹面包',
    ingredients: [
      '低钠无添加糖全麦面包（原菜单未列分量）',
      '苹果（原菜单未列分量）',
      '巴氏杀菌低钠硬质天然奶酪（原菜单未列分量）'
    ],
    steps: [
      '苹果去核去皮，蒸至完全软透，用叉压成软碎泥。',
      '选择配料明确、低钠的巴氏杀菌硬质天然奶酪，细刨碎，不使用加工奶酪酱。选择配料已核对的低钠无添加糖全麦面包，轻烤至可切软条，不烤硬。',
      '在面包上薄铺苹果软泥和少量细碎奶酪，短时加热至温热软化即可；不做厚层、拉丝或黏团。放温切细条供食，不加调味盐糖。'
    ],
    fingerFood: true,
    sizeGuide: '苹果彻底蒸软压碎，不给硬苹果块；奶酪细刨碎薄铺，夹面包剪成细条或适龄小片。',
    softnessTest: '苹果用叉轻压即散；面包和奶酪无硬块、长拉丝或黏团，若质地不合适先分开处理。',
    allergens: ['牛奶','奶','乳制品','小麦','含麸质谷物'],
    source: {
      title: '新加坡 HealthHub / Health Promotion Board：Meal Ideas: Month 12（Grilled cheese and apple wholemeal sandwich）',
      url: HPB,
      portion: '12个月早餐菜单示例，原文未列面包、苹果、奶酪的独立分量或食谱，不自行设定克数。',
      adaptation: '依据原菜单三种食材给出家常基本制备说明。苹果蒸软压碎，低钠巴氏杀菌硬质天然奶酪细刨薄铺，不额外煎炸，不做黏拉丝块；面包另查包装过敏原。不是官方逐步食谱。'
    }
  })
];
