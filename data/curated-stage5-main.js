// Individually verified NHS family meal ideas, each explicitly listed for 12+ months.
// Chinese summaries are independent rewrites; amounts are source preparation amounts,
// not individual consumption targets. The following official safety guidance informed adaptations:
// https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/preparing-food-safely/
// https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-and-drinks-to-avoid/
// https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-allergies/
const common = {
  curated: true, stage: 'stage5', stageName: '1至2岁精选', age: '12–24个月参考',
  storage: '建议现做现吃', chewingLevel: 'advanced-chewing', freezable: false,
  fruit: '', substitutions: [], mealSlots: ['午餐', '晚餐']
};

export const curatedMain = [
  {
    ...common, id: 'stage5-curated-main-01', name: '鸡肉胡萝卜玉米鸡蛋面', group: '鸡肉', protein: '鸡肉', vegetable: '胡萝卜', staple: '鸡蛋面',
    texture: '软烂短面、细碎肉菜', cookingMethod: '炖煮', fingerFood: false,
    ingredients: ['洋葱 30g','胡萝卜 50g','去皮鸡胸肉 210g','开水 400ml','植物油 1茶匙','无添加盐玉米粒 75g','低盐干鸡蛋面 100g'],
    steps: ['洋葱和胡萝卜切细，鸡胸肉去筋切碎；玉米粒沥干。','锅中加油先炒鸡肉，再加入洋葱、胡萝卜和玉米翻拌，倒入开水小火煮软。','鸡蛋面掰短后入锅，煮至面条软烂、鸡肉完全熟透；必要时补水。','盛出宝宝实际需要的份量，压开玉米粒，鸡肉再剁碎，放温后用勺喂食。'],
    sizeGuide: '面条剪短；肉切细碎，胡萝卜煮软；玉米粒压开，不以整粒硬圆形入口。',
    softnessTest: '胡萝卜和玉米能用叉压开，鸡肉熟透易撕碎，面条不发硬。',
    allergens: ['鸡蛋','蛋类','小麦','面粉','含麸质谷物'],
    source: {title:'NHS：Chicken, veg and noodle dinner',url:'https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/chicken-veg-and-noodle-dinner/',portion:'原方4份；所列为整锅食材，不要求宝宝吃完1/4锅，按实际食量盛取。',adaptation:'选无添加盐玉米及选低盐鸡蛋面并核对配料；玉米压开、面剪短、肉切细，鸡肉彻底煮熟，不额外加盐糖。'}
  },
  {
    ...common, id: 'stage5-curated-main-02', name: '鹰嘴豆花菜胡萝卜软饭', group: '豆类', protein: '鹰嘴豆', vegetable: '花菜', staple: '米饭',
    texture: '软饭、软碎蔬菜及压碎豆类', cookingMethod: '一锅焖煮', fingerFood: false,
    ingredients: ['洋葱 50g','胡萝卜 90g','花菜 85g','植物油 1茶匙','冷冻豌豆 50g','无添加盐糖的罐装熟鹰嘴豆（沥干） 200g','长粒米 150g','水 400ml'],
    steps: ['洋葱、胡萝卜切细，花菜拆小；鹰嘴豆沥干。','用油将洋葱煮炒至软，加入胡萝卜、豌豆、花菜、鹰嘴豆及淘洗过的米，拌匀。','加水盖锅小火煮至米饭熟软、蔬菜和豆类都能压碎；盛出宝宝份量并压开圆粒豆，放温即可。'],
    sizeGuide: '鹰嘴豆和豌豆逐粒压扁或压碎；花菜切软小朵，胡萝卜不留硬块。',
    softnessTest: '豆粒及菜花可轻压成碎，米饭软糯但不结成黏团。',
    allergens: ['鹰嘴豆','豌豆','豆类'],
    source: {title:'NHS：Chickpea biryani',url:'https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/chickpea-biryani/',portion:'原方约4份，食材为整锅用量，宝宝按实际食量进食。',adaptation:'原方1/2汤匙咖喱粉，本版省略作清淡家庭改编；保留其他食材用量。选无添加盐糖熟豆，煮软压碎，不额外加盐糖。'}
  },
  {
    ...common, id: 'stage5-curated-main-03', name: '豌豆奶酪烤蛋配土豆四季豆', group: '鸡蛋', protein: '鸡蛋', vegetable: '豌豆', staple: '土豆',
    texture: '松软烤蛋、软煮蔬菜', cookingMethod: '烘烤配水煮', fingerFood: true,
    ingredients: ['植物油 1/2茶匙','洋葱 30g','巴氏牛奶制全脂硬奶酪 20g','冷冻豌豆 30g','干混合香草 1小撮','鸡蛋 1个（约60g）','水 1茶匙','小土豆 4个（原方1份配菜）','去筋四季豆 40g'],
    steps: ['烤箱预热180℃（热风160℃），烤盘两个小模薄抹油，碎洋葱先烤软。','豌豆煮软压开，拌入打匀的鸡蛋、水、擦碎的奶酪及香草；分进两个小模继续烤，直到中心蛋液完全凝固。','土豆、四季豆水煮至软透，四季豆去筋切细，土豆不留整圆块。','烤蛋冷却后切窄条，与软土豆、四季豆同盘；按宝宝咀嚼能力进一步切碎。'],
    sizeGuide: '烤蛋切窄条；豌豆压开；土豆切软小块或压碎，四季豆去硬筋切细。',
    softnessTest: '蛋的中心全熟无流液；土豆、四季豆和豌豆均能用叉轻松压碎。',
    allergens: ['鸡蛋','蛋类','奶','牛奶','乳制品','奶制品','豌豆','四季豆','豆类'],
    source: {title:'NHS：Omelette pots',url:'https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/omelette-pots/',portion:'原方烤蛋2份；原文标注4个小土豆为1份配菜，四季豆40g为原方列量。宝宝不必吃完标注份量。',adaptation:'去掉原方可选黑胡椒，选择巴氏牛奶制奶酪并核对钠含量；先软化压开豌豆，蛋完全熟透，蔬菜煮软切开。不加盐糖。'}
  },
  {
    ...common, id: 'stage5-curated-main-04', name: '三文鱼豌豆烩饭配红甜椒', group: '鱼', protein: '三文鱼', vegetable: '豌豆', staple: '米饭',
    texture: '湿软米饭、拆碎鱼肉及软蔬菜', cookingMethod: '烘烤配炖煮', fingerFood: false,
    ingredients: ['洋葱 1/4个','大蒜 1/2瓣','水 150ml','小块三文鱼柳 1块（原方取1/2块搭配）','植物油 1茶匙','冷冻豌豆 1又1/2汤匙','白米 25g','去籽红甜椒 3条'],
    steps: ['烤箱预热200℃（热风180℃）。鱼柳烤至全熟，剔除皮、骨和细刺。','用油将碎洋葱、大蒜煮炒至软，加入洗过的米、豌豆和水，盖锅小火煮到米饭熟透；必要时补水。','红甜椒另煮至叉可压软，去籽去硬皮；豌豆压开。','取原方半块熟鱼仔细检查无刺，拆成细片混入软饭，搭配切软碎的甜椒，放温后食用。'],
    sizeGuide: '鱼肉去刺拆碎；豌豆压开；甜椒煮软去硬皮切碎或窄条。',
    softnessTest: '鱼肉熟透能用叉轻拨散，软饭和甜椒能轻压成碎。',
    allergens: ['鱼','鱼类','三文鱼','豌豆','豆类'],
    source: {title:'NHS：Tasty salmon risotto',url:'https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/tasty-salmon-risotto/',portion:'原方1份；小鱼柳1块仅使用半块配饭，另一半可供同餐家人；按宝宝实际食量盛取。',adaptation:'按原方烘烤和煮饭用量，鱼全熟并反复去刺，豌豆压开、甜椒软化去硬皮。不使用加盐高汤或额外盐糖。'}
  },
  {
    ...common, id: 'stage5-curated-main-05', name: '红腰豆红薯番茄炖菜配全麦面包', group: '豆类', protein: '红腰豆', vegetable: '红甜椒', staple: '红薯与全麦面包',
    texture: '软炖菜、稀释花生酱和软窄面包条', cookingMethod: '炖煮', fingerFood: false,
    ingredients: ['洋葱 50g','红甜椒 60g','去皮红薯 110g','去筋四季豆 40g','植物油 1茶匙','无添加盐糖的罐装碎番茄 150g','无添加盐糖的罐装熟红腰豆（沥干） 180g','无添加盐糖的细滑花生酱 20g','水 150ml','低盐全麦面包 1片（原方1份配菜）'],
    steps: ['洋葱、甜椒、红薯和四季豆处理后切细，选无添加盐糖的熟罐装红腰豆，沥干并冲洗后压开。','锅中加油先炒软洋葱，再放其他蔬菜、番茄、熟红腰豆和水；将花生酱完全搅散进炖汁。','盖锅小火炖至红薯及菜豆完全软透，盛出前压碎豆粒并检查没有黏稠花生酱团。','配柔软全麦面包窄条，不留硬烤边；宝宝按实际食量用勺进食。'],
    sizeGuide: '红腰豆压碎，红薯压软，四季豆去筋细切；面包切窄条，花生酱不可单独喂食。',
    softnessTest: '豆和红薯能被叉压碎，炖汁均匀无黏团，面包质地不干硬。',
    allergens: ['花生','小麦','面粉','含麸质谷物','红腰豆','四季豆','豆类'],
    source: {title:'NHS：African sweet potato stew',url:'https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/african-sweet-potato-stew/',portion:'原方约4份炖菜；1片全麦面包是原文1份配菜用量，宝宝按实际食量盛取。',adaptation:'原方1/4茶匙辣椒粉及1茶匙面包涂抹酱均省略；保留炖菜主要食材量。花生酱只用于完全拌入炖汁；须已耐受花生，选择低盐面包及无添加盐糖的熟红腰豆罐头，核对配料，沥洗并压碎红腰豆。无额外盐糖。'}
  },
  {
    ...common, id: 'stage5-curated-main-06', name: '甜椒鸡肉软卷饼配原味酸奶', group: '鸡肉', protein: '鸡肉', vegetable: '红甜椒', staple: '小麦软卷饼',
    texture: '细嫩鸡肉、软蔬菜与窄软饼条', cookingMethod: '煮炒', fingerFood: true,
    ingredients: ['去籽红甜椒 1又1/4个','洋葱 1又1/2个','甜红椒粉 1/2茶匙','大蒜 1小瓣','孜然粉 1/2茶匙','植物油 2茶匙','去皮小鸡胸肉 2块','低盐中号小麦软卷饼 1/2张（原方1份）','巴氏牛奶制全脂无糖原味酸奶 1/2汤匙（原方1份）'],
    steps: ['甜椒、洋葱切细；鸡胸肉去筋切细条。纯甜椒粉、孜然、大蒜和油拌入肉菜。','锅中中火煮炒至鸡肉完全熟透、蔬菜软烂，避免炒焦；把肉切得更细。','软饼加温保持柔软，切窄条；酸奶少量抹匀，肉菜可与饼分开供食，避免整个紧实卷团入口。'],
    sizeGuide: '鸡肉细条或细碎，甜椒煮软去硬皮；饼切短窄软条，不整张卷紧、不塞大口。',
    softnessTest: '鸡肉全熟易撕开，甜椒能用叉压软，饼不干硬或黏团。',
    allergens: ['小麦','面粉','含麸质谷物','奶','牛奶','乳制品','奶制品'],
    source: {title:'NHS：Chicken fajitas',url:'https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/chicken-fajitas/',portion:'原方肉菜4份；半张饼与半汤匙酸奶为原方1份配搭，宝宝不必吃完。',adaptation:'原方1/4茶匙辣椒粉省略；甜椒粉、孜然为纯无盐香辛料，若未耐受可不放。原方紧卷改为分食软窄饼条，鸡肉熟透切细，选巴氏牛奶制无糖酸奶、低盐饼皮并核对配料，不额外加盐糖。'}
  },
  {
    ...common, id: 'stage5-curated-main-07', name: '番茄蘑菇牛肉末意面', group: '牛肉', protein: '牛肉', vegetable: '蘑菇', staple: '意大利面',
    texture: '软短面、细碎牛肉和浓稠软蔬菜酱', cookingMethod: '炖煮拌面', fingerFood: false,
    ingredients: ['洋葱 60g','甜椒 60g','植物油 1茶匙','罗勒叶 5片（可选）','无添加盐糖的罐装碎番茄 300g','瘦牛肉末 180g','蘑菇 48g','水 70ml','低盐干小麦意大利面 35g（原方1份配面）'],
    steps: ['洋葱、甜椒、蘑菇切碎。锅中加油将洋葱、甜椒煮炒软化。','下牛肉末，边炒边打散，再加入蘑菇、碎番茄、水及可选罗勒，小火炖至牛肉完全熟透、蔬菜软烂。','另煮意大利面至软透，剪成短段；盛取适量肉酱拌匀，放温即可。'],
    sizeGuide: '绞肉充分打散，蘑菇和甜椒切细软烂，意面剪短，不留长条和硬块。',
    softnessTest: '牛肉末全熟松散无硬结，蔬菜和面条可用叉轻压断。',
    allergens: ['小麦','面粉','含麸质谷物'],
    source: {title:'NHS：Spag bol',url:'https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/spag-bol/',portion:'原方约4份肉酱；干意面35g为原文1份配面量，并非必须吃完。',adaptation:'选配料已核对的低盐普通小麦意面（不用额外添加蛋的品种），罐装番茄无添加盐糖；牛肉全熟、细碎及面剪短。不额外调盐糖。'}
  },
  {
    ...common, id: 'stage5-curated-main-08', name: '奶酪番茄豌豆通心粉', group: '奶类', protein: '奶酪', vegetable: '豌豆', staple: '通心粉',
    texture: '软通心粉、顺滑奶酪汁与压碎豌豆', cookingMethod: '水煮配煮酱', fingerFood: false,
    ingredients: ['低盐小麦通心粉 45g','巴氏牛奶制全脂硬奶酪 7g','番茄 1片','植物油 1茶匙','普通小麦面粉 1/4汤匙','巴氏杀菌全脂牛奶 55ml','冷冻豌豆 40g'],
    steps: ['通心粉另锅煮软，奶酪擦碎，番茄切细。','锅中低温热油并拌入面粉，逐次加入全脂牛奶，搅煮成均匀的软稠酱，面粉熟透。','加入擦碎奶酪和番茄，煮至软匀并拌入沥干通心粉。','豌豆另煮软后压开，面条剪成软小段，放温与酱汁一起食用。'],
    sizeGuide: '通心粉切开剪短，豌豆逐粒压开，奶酪擦成细丝融入汁中。',
    softnessTest: '通心粉轻压能断、豌豆轻压即碎，奶酪汁顺滑且无生面粉或硬团。',
    allergens: ['奶','牛奶','乳制品','奶制品','小麦','面粉','含麸质谷物','豌豆','豆类'],
    source: {title:'NHS：Mac and cheese',url:'https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/mac-and-cheese/',portion:'原方1份，宝宝按实际食量盛取，不强迫吃完。',adaptation:'原方1茶匙植物油涂抹酱改为等量植物油；奶和硬奶酪须是巴氏牛乳制品，选择已核对配料的低盐普通小麦通心粉（不用额外添加蛋的品种），豌豆煮软压开，不额外加盐糖。'}
  }
].map(recipe => ({
  ...recipe,
  sizeGuide: `${recipe.sizeGuide} 宝宝清醒坐直，全程看护。`,
  source: {
    ...recipe.source,
    adaptation: `${recipe.source.adaptation} 家长须核对全部配料及宝宝已知过敏、耐受情况；首次潜在过敏原单独少量尝试。`
  }
}));
