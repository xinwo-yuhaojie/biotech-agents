/*
 * js/keywords.js —— 关键词板块
 * 全局导出：window.BioKeywords（init）
 * 140+ 个生物技术关键词：按知识库 13 个分类分组展示，标签大小按「高频考点」分 3 档（hot/mid/ext）。
 * 支持实时搜索过滤（含计数与空状态）；点击关键词跳转到问答板块并以该词提问。
 * 分组标题用内联样式渲染，避免依赖新增 CSS（不改动 css/ 与 index.html）。
 */
(function (root) {
  'use strict';

  // 每个分组：cat 对应 BioKB 分类 id；words 按热度三档（hot 高频考点 / mid 常用 / ext 拓展）
  const GROUPS = [
    {
      cat: 'molbio', name: '分子生物学', icon: '🧬',
      hot: ['DNA', '中心法则', '转录', '翻译', '孟德尔分离定律', '自由组合定律'],
      mid: ['RNA', 'DNA复制', '双螺旋', '遗传密码', '连锁互换', '交换值', '伴性遗传', 'Hardy-Weinberg'],
      ext: ['端粒', '内含子', '外显子', '表观遗传', '启动子', '操纵子',
        'lac 操纵子', '可变剪接', '增强子', '核小体', '端粒酶', '碱基互补配对', '半保留复制', '冈崎片段']
    },
    {
      cat: 'gene', name: '基因工程/CRISPR', icon: '✂️',
      hot: ['CRISPR', 'PCR', '质粒', '先导编辑', '基因敲除'],
      mid: ['Cas9', '载体', '限制性内切酶', '转基因', 'sgRNA', '同源重组修复', '蓝白斑筛选'],
      ext: ['转化', 'RNA干扰', '碱基编辑', '脱靶效应', '分子克隆', '基因治疗',
        '农杆菌转化', '感受态细胞', '穿梭载体', '条件性敲除', '基因敲入', '噬菌体展示', '逆转录病毒载体', '慢病毒载体']
    },
    {
      cat: 'protein', name: '蛋白质', icon: '🔗',
      hot: ['蛋白质', '四级结构', '氨基酸', 'α 螺旋', 'β 折叠'],
      mid: ['一级结构', '分子伴侣', '肽键', '蛋白质折叠', '疏水作用', '二硫键', '亲和层析'],
      ext: ['翻译后修饰', '蛋白质变性', '别构效应', '结构域', '膜蛋白', '朊病毒',
        '圆二色性', '分子筛层析', '等电聚焦', '泛素化', 'SUMO 化', '糖基化', '磷酸化']
    },
    {
      cat: 'cell', name: '细胞生物学', icon: '🔬',
      hot: ['细胞', '线粒体', '细胞凋亡', 'GPCR', '细胞信号通路'],
      mid: ['有丝分裂', '减数分裂', '细胞膜', '核糖体', '主动运输', '胞吞作用', '细胞周期检查点'],
      ext: ['内质网', '细胞周期', '细胞骨架', '干细胞', '胞吞胞吐', '信号转导',
        '第二信使', '受体酪氨酸激酶', '自噬', '溶酶体', '中心体', '微管', '联会', '交叉互换']
    },
    {
      cat: 'enzyme', name: '酶', icon: '⚗️',
      hot: ['酶', '活性中心', '米氏方程', '竞争性抑制'],
      mid: ['米氏常数', '酶抑制剂', '辅酶', '酶专一性', '非竞争性抑制', '反竞争性抑制', '转换数kcat'],
      ext: ['核酶', '固定化酶', '别构调节', '酶活力', '诱导契合',
        '双倒数作图', '别构酶', '酶原激活', '同工酶', '辅因子', '酸碱催化', '共价催化']
    },
    {
      cat: 'metab', name: '代谢', icon: '🔋',
      hot: ['ATP', '糖酵解', '代谢', '糖异生', '酮体'],
      mid: ['三羧酸循环', '氧化磷酸化', '光合作用', '脂肪酸β氧化', '底物水平磷酸化', '磷酸戊糖途径', '氨基酸代谢'],
      ext: ['卡尔文循环', '电子传递链', '脂肪酸氧化', '尿素循环', '代谢调节',
        '丙酮酸脱氢酶', 'Rubisco', 'C4 途径', '光呼吸', '巴斯德效应', '乙酰辅酶A', '己糖激酶', '血糖调节']
    },
    {
      cat: 'bioinfo', name: '生物信息学', icon: '💻',
      hot: ['基因测序', '基因组学', '序列比对', '差异表达分析', '高通量测序'],
      mid: ['生物数据库', 'BLAST', '系统发育树', '文库构建', '测序覆盖度', '多序列比对'],
      ext: ['RNA-seq', '转录组', 'AlphaFold', '基因组组装', 'NCBI', 'UniProt',
        'KEGG', 'GO 注释', 'SNP', 'Indel', '连锁不平衡', '单细胞测序', '火山图', '批次效应', 'pLDDT', '同源建模']
    },
    {
      cat: 'struct', name: '结构生物学', icon: '🧊',
      hot: ['结构生物学', '冷冻电镜', '虚拟筛选', '电子密度图'],
      mid: ['X射线晶体学', 'PDB', '核磁共振', '相位问题', '分子置换法', '单颗粒重构'],
      ext: ['分子对接', 'B型DNA', '病毒衣壳', '分辨率', '三维结构',
        'CTF 校正', '局部分辨率', 'mmCIF', '化学位移', '同位素标记', 'R 因子']
    },
    {
      cat: 'immuno', name: '免疫与疫苗', icon: '🛡️',
      hot: ['疫苗', '抗原', '抗体', '抗原提呈', 'MHC 分子'],
      mid: ['mRNA疫苗', '先天免疫', '适应性免疫', '补体系统', '超敏反应', '细胞因子'],
      ext: ['T细胞', 'B细胞', 'MHC', '单克隆抗体', '免疫记忆', 'CAR-T',
        'IgG', 'IgM', '中和抗体', '穿孔素', '颗粒酶', '免疫突触', '免疫耐受', '树突状细胞', '肥大细胞']
    },
    {
      cat: 'microbe', name: '微生物与发酵', icon: '🦠',
      hot: ['细菌', '发酵', '抗生素', '微生物生长曲线', '芽孢'],
      mid: ['培养基', '生长曲线', '革兰氏染色', '肽聚糖', '荚膜', '鞭毛'],
      ext: ['耐药性', '噬菌体', '微生物组', '发酵罐', '极端微生物', '灭菌',
        '脂多糖', '磷壁酸', '溶原循环', '裂解循环', '接合', '转导', '生物被膜', '次级代谢产物', '兼性厌氧']
    },
    {
      cat: 'synbio', name: '合成生物学', icon: '🧩',
      hot: ['合成生物学', '基因线路', '正交线路', '生物铸造厂'],
      mid: ['代谢工程', '底盘细胞', '定向进化', '双稳态开关', '振荡线路', '元件表征'],
      ext: ['BioBrick', '生物元件', '最小基因组', '无细胞系统', '生物传感器',
        'Golden Gate', '高通量筛选', '辅因子平衡', '解除反馈抑制', 'DNA 洗牌', 'PHA']
    },
    {
      cat: 'labtech', name: '实验技术与安全', icon: '🧪',
      hot: ['电泳', 'Western blot', 'ELISA', '数字 PCR', '免疫荧光'],
      mid: ['凝胶电泳', 'SDS-PAGE', 'qPCR', '细胞培养', 'Southern 印迹', 'Northern 印迹', '高压灭菌'],
      ext: ['流式细胞术', '离心', '显微镜', '分光光度法', '无菌操作', '蛋白纯化',
        '支原体污染', '生物安全柜', '梯度稀释', '涂布平板', '荧光补偿', '细胞传代', '冻存复苏']
    },
    {
      cat: 'ethics', name: '伦理与生物安全', icon: '⚖️',
      hot: ['基因编辑伦理', '生物安全', '人类胚胎编辑', '功能获得研究'],
      mid: ['知情同意', '3R原则', '生殖系编辑', '营养缺陷型遏制', '生物安保', '双重用途审查'],
      ext: ['BSL', '双重用途', '基因隐私', '转基因监管', '惠益分享', '伦理审查',
        '合成序列筛查', '杀伤开关', '数据分级授权', '生物遏制', '动物福利']
    }
  ];

  // 新增词条的「中英对照 + 简要释义」：以 title 悬浮提示呈现，并参与搜索匹配（不改变渲染结构）
  const META = {
    /* 分子生物学 */
    '孟德尔分离定律': ['law of segregation', '等位基因随同源染色体分开而分离，F₂ 表现型约 3:1。'],
    '自由组合定律': ['law of independent assortment', '非同源染色体上的非等位基因自由组合，F₂ 约 9:3:3:1。'],
    '连锁互换': ['linkage and crossing over', '同一染色体上的基因连锁，交叉互换产生少量重组型配子。'],
    '交换值': ['recombination frequency', '重组型配子占总配子的比例，反映基因间的相对距离。'],
    '伴性遗传': ['sex-linked inheritance', '基因位于性染色体上，性状表现与性别相关联。'],
    'Hardy-Weinberg': ['Hardy-Weinberg equilibrium', '理想种群中基因频率世代不变，p²+2pq+q²=1。'],
    'lac 操纵子': ['lac operon', '原核诱导型调控模型，有乳糖时解除阻遏启动转录。'],
    '可变剪接': ['alternative splicing', '同一前体 mRNA 的不同剪接方式产生多种蛋白质。'],
    '增强子': ['enhancer', '可远距离提高转录效率的 DNA 调控元件。'],
    '核小体': ['nucleosome', 'DNA 缠绕组蛋白八聚体形成的染色质基本单位。'],
    '端粒酶': ['telomerase', '以自带 RNA 为模板逆转录延长端粒的核糖核蛋白。'],
    '碱基互补配对': ['complementary base pairing', 'A 与 T、G 与 C 通过氢键特异性配对。'],
    '半保留复制': ['semiconservative replication', '子代 DNA 各保留一条母链与一条新链。'],
    '冈崎片段': ['Okazaki fragment', '后随链上不连续合成的短 DNA 片段。'],
    /* 基因工程 */
    '先导编辑': ['prime editing', '用切口酶加逆转录酶与 pegRNA 实现小片段精准改写。'],
    '基因敲除': ['gene knockout', '使目标基因功能丧失以研究其作用。'],
    'sgRNA': ['single guide RNA', '引导 Cas 蛋白到靶位点的嵌合引导 RNA。'],
    '同源重组修复': ['homology-directed repair, HDR', '以同源模板精确修复双链断裂，可实现敲入。'],
    '蓝白斑筛选': ['blue-white screening', '利用 lacZα 插入失活区分重组子与空载体。'],
    '农杆菌转化': ['Agrobacterium-mediated transformation', '借 Ti 质粒的 T-DNA 把外源基因导入植物基因组。'],
    '感受态细胞': ['competent cell', '经处理后能摄取外源 DNA 的宿主细胞。'],
    '穿梭载体': ['shuttle vector', '可在两种宿主中复制并被筛选的载体。'],
    '条件性敲除': ['conditional knockout', '用 Cre-LoxP 在特定组织或时期删除目标基因。'],
    '基因敲入': ['gene knock-in', '在基因组特定位点插入外源序列。'],
    '噬菌体展示': ['phage display', '把多肽或抗体片段展示于噬菌体表面进行体外筛选。'],
    '逆转录病毒载体': ['retroviral vector', '经逆转录整合到宿主基因组，适合稳定表达。'],
    '慢病毒载体': ['lentiviral vector', '可感染非分裂细胞并长期整合表达。'],
    /* 蛋白质 */
    'α 螺旋': ['alpha helix', '常见的蛋白质二级结构，每圈约 3.6 个残基。'],
    'β 折叠': ['beta sheet', '由氢键维系的片层状二级结构，分平行与反平行。'],
    '疏水作用': ['hydrophobic interaction', '非极性侧链聚集避水，是折叠的主要驱动力。'],
    '二硫键': ['disulfide bond', '两个半胱氨酸巯基氧化形成的共价交联。'],
    '亲和层析': ['affinity chromatography', '利用特异性结合一步富集目标蛋白。'],
    '圆二色性': ['circular dichroism', '据远紫外信号估算二级结构含量与热稳定性。'],
    '分子筛层析': ['size-exclusion chromatography', '按分子大小分离，大分子先流出。'],
    '等电聚焦': ['isoelectric focusing', '按蛋白质等电点进行分离的电泳技术。'],
    '泛素化': ['ubiquitination', '共价连接泛素，标记蛋白降解或改变功能。'],
    'SUMO 化': ['SUMOylation', '类泛素小蛋白修饰，影响定位与稳定性。'],
    '糖基化': ['glycosylation', '共价连接糖链，影响折叠、识别与稳定性。'],
    '磷酸化': ['phosphorylation', '加磷酸基调控酶活性与信号转导。'],
    /* 细胞生物学 */
    'GPCR': ['G protein-coupled receptor', '七次跨膜受体，经 G 蛋白传递胞外信号。'],
    '细胞信号通路': ['cell signaling pathway', '受体接收信号后经级联反应引发细胞应答。'],
    '主动运输': ['active transport', '逆浓度梯度转运，需载体并消耗能量。'],
    '胞吞作用': ['endocytosis', '细胞膜内陷形成囊泡摄取大分子物质。'],
    '细胞周期检查点': ['cell cycle checkpoint', '在关键节点核查状态以决定是否继续分裂。'],
    '第二信使': ['second messenger', 'cAMP、Ca²⁺等胞内小分子，负责放大信号。'],
    '受体酪氨酸激酶': ['receptor tyrosine kinase', '结合配体后自磷酸化并启动下游级联。'],
    '自噬': ['autophagy', '包裹自身组分送至溶酶体降解以实现回收。'],
    '溶酶体': ['lysosome', '含多种酸性水解酶的降解性细胞器。'],
    '中心体': ['centrosome', '动物细胞主要的微管组织中心。'],
    '微管': ['microtubule', '由微管蛋白组成的骨架纤维，参与运输与分裂。'],
    '联会': ['synapsis', '减数分裂前期同源染色体两两配对的现象。'],
    '交叉互换': ['crossing over', '非姐妹染色单体间交换片段，产生新组合。'],
    /* 酶 */
    '米氏方程': ['Michaelis-Menten equation', 'v = Vmax·[S]/(Km+[S])，描述速率与底物浓度关系。'],
    '竞争性抑制': ['competitive inhibition', '抑制剂与底物争夺活性中心，Km 升高 Vmax 不变。'],
    '非竞争性抑制': ['noncompetitive inhibition', '抑制剂结合别处，Vmax 下降而 Km 基本不变。'],
    '反竞争性抑制': ['uncompetitive inhibition', '只结合酶-底物复合物，Km 与 Vmax 同比例下降。'],
    '转换数kcat': ['turnover number kcat', '单位时间每个酶分子催化的底物分子数。'],
    '双倒数作图': ['Lineweaver-Burk plot', '把米氏方程线性化，由截距读出 Km 与 Vmax。'],
    '别构酶': ['allosteric enzyme', '活性受别构效应物调节的寡聚酶。'],
    '酶原激活': ['zymogen activation', '无活性前体经有限水解获得活性。'],
    '同工酶': ['isoenzyme', '催化同一反应但结构与性质不同的酶。'],
    '辅因子': ['cofactor', '金属离子或辅酶等非蛋白成分，协助催化。'],
    '酸碱催化': ['acid-base catalysis', '通过给出或接受质子稳定过渡态。'],
    '共价催化': ['covalent catalysis', '形成瞬时共价中间体降低活化能。'],
    /* 代谢 */
    '糖异生': ['gluconeogenesis', '以非糖前体合成葡萄糖，主要在肝脏进行。'],
    '酮体': ['ketone bodies', '肝脏由乙酰-CoA 生成，供脑等肝外组织在饥饿时利用。'],
    '脂肪酸β氧化': ['beta-oxidation', '每轮切下 2 个碳生成乙酰-CoA 与还原力。'],
    '底物水平磷酸化': ['substrate-level phosphorylation', '高能底物直接把磷酸基转给 ADP 生成 ATP。'],
    '磷酸戊糖途径': ['pentose phosphate pathway', '产生 NADPH 与核糖-5-磷酸的旁路代谢。'],
    '氨基酸代谢': ['amino acid metabolism', '包括脱氨、转氨与尿素生成等过程。'],
    '丙酮酸脱氢酶': ['pyruvate dehydrogenase', '把丙酮酸转为乙酰-CoA 的关键酶复合体。'],
    'Rubisco': ['ribulose bisphosphate carboxylase', '固定 CO₂ 的关键酶，地球上含量最高的酶。'],
    'C4 途径': ['C4 pathway', '以空间分离方式提高 CO₂ 浓度、减少光呼吸。'],
    '光呼吸': ['photorespiration', 'Rubisco 加氧反应引起的耗能副过程。'],
    '巴斯德效应': ['Pasteur effect', '有氧条件抑制糖酵解速率的现象。'],
    '乙酰辅酶A': ['acetyl-CoA', '糖、脂、氨基酸代谢交汇的关键中间产物。'],
    '己糖激酶': ['hexokinase', '催化葡萄糖磷酸化，是糖酵解的第一步。'],
    '血糖调节': ['blood glucose regulation', '由胰岛素与胰高血糖素共同维持血糖稳定。'],
    /* 生物信息学 */
    '差异表达分析': ['differential expression analysis', '比较不同条件下基因表达量的显著变化。'],
    '高通量测序': ['high-throughput sequencing', '并行测定海量 DNA 片段的测序技术。'],
    '文库构建': ['library preparation', '加接头并控制插入片段，为测序做准备。'],
    '测序覆盖度': ['sequencing coverage', '基因组中被 reads 覆盖的碱基比例。'],
    '多序列比对': ['multiple sequence alignment', '同时比对多条序列以寻找保守区域。'],
    'KEGG': ['Kyoto Encyclopedia of Genes and Genomes', '汇总代谢与信号通路的数据库。'],
    'GO 注释': ['Gene Ontology annotation', '按分子功能、细胞组分与生物过程归类基因。'],
    'SNP': ['single nucleotide polymorphism', '基因组中单碱基的常见变异。'],
    'Indel': ['insertion and deletion', '小片段的插入或缺失变异。'],
    '连锁不平衡': ['linkage disequilibrium', '相邻位点等位基因的非随机组合程度。'],
    '单细胞测序': ['single-cell sequencing', '在单细胞分辨率上测定基因组或转录组。'],
    '火山图': ['volcano plot', '以差异倍数与显著性展示差异表达结果。'],
    '批次效应': ['batch effect', '不同实验批次引入的系统性偏差。'],
    'pLDDT': ['predicted LDDT', 'AlphaFold 给出的逐残基结构置信度评分。'],
    '同源建模': ['homology modeling', '以同源结构为模板构建目标蛋白模型。'],
    /* 结构生物学 */
    '虚拟筛选': ['virtual screening', '用对接从化合物库中低成本富集候选分子。'],
    '电子密度图': ['electron density map', '由衍射数据重建的原子分布图。'],
    '相位问题': ['phase problem', '衍射丢失相位、需额外方法求解的难题。'],
    '分子置换法': ['molecular replacement', '用同源模型作为搜索模型求解相位。'],
    '单颗粒重构': ['single-particle reconstruction', '由大量二维投影重建三维结构。'],
    'CTF 校正': ['CTF correction', '校正电镜衬度传递函数造成的图像失真。'],
    '局部分辨率': ['local resolution', '结构不同区域的分辨率差异，柔性区通常较低。'],
    'mmCIF': ['macromolecular Crystallographic Information File', 'PDB 采用的扩展结构数据格式。'],
    '化学位移': ['chemical shift', '核磁共振频率偏移，反映原子化学环境。'],
    '同位素标记': ['isotope labeling', '引入 ¹⁵N/¹³C 以提高核磁灵敏度与维度。'],
    'R 因子': ['R factor', '衡量结构模型与衍射数据吻合程度的指标。'],
    /* 免疫与疫苗 */
    '抗原提呈': ['antigen presentation', '把抗原肽装载于 MHC 分子上供 T 细胞识别。'],
    'MHC 分子': ['major histocompatibility complex', '呈递抗原肽、决定移植排斥与 T 细胞识别。'],
    '补体系统': ['complement system', '经三条途径激活，参与溶菌、调理与炎症。'],
    '超敏反应': ['hypersensitivity', '免疫应答过强造成的组织损伤，分四型。'],
    '细胞因子': ['cytokine', '免疫细胞间传递信号的可溶性小蛋白。'],
    'IgG': ['immunoglobulin G', '含量最高、可通过胎盘的抗体类型。'],
    'IgM': ['immunoglobulin M', '五聚体，初次应答中最早出现的抗体。'],
    '中和抗体': ['neutralizing antibody', '直接阻断病原体感染力或毒素活性的抗体。'],
    '穿孔素': ['perforin', '在靶细胞膜上打孔，协助颗粒酶进入。'],
    '颗粒酶': ['granzyme', '进入靶细胞后激活 caspase 并诱导凋亡。'],
    '免疫突触': ['immune synapse', 'T 细胞与抗原提呈细胞接触形成的特化界面。'],
    '免疫耐受': ['immune tolerance', '免疫系统对自身抗原不产生应答的状态。'],
    '树突状细胞': ['dendritic cell', '功能最强的专职抗原提呈细胞。'],
    '肥大细胞': ['mast cell', '结合 IgE 后脱颗粒，介导速发型超敏反应。'],
    /* 微生物与发酵 */
    '微生物生长曲线': ['microbial growth curve', '延滞期、对数期、稳定期与衰亡期的变化规律。'],
    '芽孢': ['endospore', '细菌形成的高度抗逆休眠体，是灭菌的指示对象。'],
    '肽聚糖': ['peptidoglycan', '细菌细胞壁的网状大分子，由聚糖与短肽交联而成。'],
    '荚膜': ['capsule', '细菌外层的多糖结构，抗干燥并抗吞噬。'],
    '鞭毛': ['flagellum', '细菌的运动器官，由质子动力势驱动旋转。'],
    '脂多糖': ['lipopolysaccharide, LPS', '革兰阴性菌外膜成分，是内毒素的主要来源。'],
    '磷壁酸': ['teichoic acid', '革兰阳性菌细胞壁的特征成分。'],
    '溶原循环': ['lysogenic cycle', '噬菌体 DNA 整合为前噬菌体并随宿主复制。'],
    '裂解循环': ['lytic cycle', '噬菌体大量复制后裂解宿主释放子代。'],
    '接合': ['conjugation', '经菌毛接触传递质粒的水平基因转移方式。'],
    '转导': ['transduction', '由噬菌体误包装并携带供体 DNA 的转移方式。'],
    '生物被膜': ['biofilm', '细菌附着表面形成的胞外基质包裹群落。'],
    '次级代谢产物': ['secondary metabolite', '非生长必需的代谢物，如抗生素与色素。'],
    '兼性厌氧': ['facultative anaerobe', '有氧无氧条件下均可生长的微生物。'],
    /* 合成生物学 */
    '正交线路': ['orthogonal circuit', '与宿主调控网络互不干扰的人工线路。'],
    '生物铸造厂': ['biofoundry', '把设计-构建-测试循环自动化的设施。'],
    '双稳态开关': ['bistable switch', '两个相互抑制单元构成的可长期保持的双态线路。'],
    '振荡线路': ['oscillatory circuit', '周期性开关表达的基因线路。'],
    '元件表征': ['part characterization', '用统一单位测量并描述元件的性能。'],
    'Golden Gate': ['Golden Gate assembly', '用 IIS 型限制酶实现多片段无缝定向组装。'],
    '高通量筛选': ['high-throughput screening', '用自动化手段快速评价大量突变体。'],
    '辅因子平衡': ['cofactor balancing', '调节 NADH/NADPH 供给以匹配合成途径需求。'],
    '解除反馈抑制': ['relief of feedback inhibition', '去除终产物对上游酶的抑制以提高通量。'],
    'DNA 洗牌': ['DNA shuffling', '重组多个亲本基因片段以组合优良突变。'],
    'PHA': ['polyhydroxyalkanoate', '由微生物合成的可降解生物塑料。'],
    /* 实验技术与安全 */
    '数字 PCR': ['digital PCR', '通过分区计数实现无需标准曲线的绝对定量。'],
    '免疫荧光': ['immunofluorescence', '用荧光标记抗体定位细胞中的目标抗原。'],
    'Southern 印迹': ['Southern blot', '用标记探针检测特定 DNA 序列。'],
    'Northern 印迹': ['Northern blot', '检测特定 RNA 的大小与表达量。'],
    '高压灭菌': ['autoclaving', '121 ℃ 湿热灭菌以杀灭包括芽孢在内的微生物。'],
    '支原体污染': ['mycoplasma contamination', '细胞培养中隐蔽且影响结果的常见污染。'],
    '生物安全柜': ['biological safety cabinet', '同时保护操作者、样品与环境的负压柜体。'],
    '梯度稀释': ['serial dilution', '按比例逐级稀释样品以获得可计数的浓度。'],
    '涂布平板': ['spread plate', '把稀释样品涂布于平板以分离单菌落。'],
    '荧光补偿': ['fluorescence compensation', '校正多色荧光通道之间的光谱重叠。'],
    '细胞传代': ['cell passaging', '把培养细胞按一定比例转移到新培养容器。'],
    '冻存复苏': ['cryopreservation and thawing', '低温保存细胞并在需要时恢复培养。'],
    /* 伦理与生物安全 */
    '人类胚胎编辑': ['human embryo editing', '对人类胚胎进行基因编辑，涉及可遗传改变。'],
    '功能获得研究': ['gain-of-function research', '增强病原体传播力或毒力的高风险研究。'],
    '营养缺陷型遏制': ['auxotrophic containment', '工程菌缺失必需基因，离开特定环境即死亡。'],
    '生物安保': ['biosecurity', '防止生物材料被窃取或恶意使用的措施。'],
    '双重用途审查': ['dual-use review', '评估兼具民生价值与被滥用风险的研究。'],
    '合成序列筛查': ['synthetic sequence screening', '对 DNA 合成订单做序列与身份审查。'],
    '杀伤开关': ['kill switch', '工程生物在设定条件下启动自毁的线路。'],
    '数据分级授权': ['tiered data access', '按级别审批管理敏感基因数据的访问。'],
    '生物遏制': ['biocontainment', '用物理与生物手段限制工程生物扩散。'],
    '动物福利': ['animal welfare', '关注实验动物的饲养环境与痛苦减轻。']
  };

  // 热度档位对应的样式类（复用现有 .kw-tag.s1~s4）
  const TIER_CLASS = { hot: 's4', mid: 's2', ext: 's1' };
  const TIERS = ['hot', 'mid', 'ext'];

  // 扁平词表（用于计数与检索统计）
  const KEYWORDS = (function () {
    const list = [];
    GROUPS.forEach(function (g) {
      TIERS.forEach(function (t) {
        (g[t] || []).forEach(function (w) { list.push({ w: w, cat: g.cat, tier: t }); });
      });
    });
    return list;
  })();

  let cloud, input, count;

  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function render() {
    if (!cloud) return;
    cloud.innerHTML = GROUPS.map(function (g) {
      const tags = TIERS.map(function (t) {
        return (g[t] || []).map(function (w) {
          const meta = META[w];
          const en = meta ? meta[0] : '';
          const tip = meta ? (w + ' · ' + meta[0] + '：' + meta[1]) : w;
          return '<span class="kw-tag ' + TIER_CLASS[t] + '" data-kw="' + esc(w) + '" data-cat="' + esc(g.cat) +
            '" data-en="' + esc(en) + '" title="' + esc(tip) + '" tabindex="0">' + esc(w) + '</span>';
        }).join('');
      }).join('');
      const total = (g.hot || []).length + (g.mid || []).length + (g.ext || []).length;
      return '<div class="kw-group" data-group="' + esc(g.cat) + '" style="flex:1 0 100%">' +
        '<div class="kw-group-title" style="flex:1 0 100%;margin:16px 0 8px;font-size:14px;font-weight:700;color:#1f9d72">' +
        esc(g.icon) + ' ' + esc(g.name) + ' · ' + total + '</div>' +
        '<div class="kw-group-tags" style="display:flex;flex-wrap:wrap;gap:10px">' + tags + '</div></div>';
    }).join('');
    if (count) count.textContent = '共 ' + KEYWORDS.length + ' 个关键词（' + GROUPS.length + ' 个分类）';
    bindTags();
  }

  function bindTags() {
    if (!cloud) return;
    Array.prototype.forEach.call(cloud.querySelectorAll('.kw-tag'), function (tag) {
      const go = function () {
        const kw = tag.getAttribute('data-kw');
        if (window.BioApp) window.BioApp.openChatWith(kw);
      };
      tag.addEventListener('click', go);
      tag.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    });
  }

  function filter(q) {
    if (!cloud) return;
    const term = (q || '').toLowerCase();
    let shown = 0;
    Array.prototype.forEach.call(cloud.querySelectorAll('.kw-group'), function (group) {
      let groupShown = 0;
      Array.prototype.forEach.call(group.querySelectorAll('.kw-tag'), function (tag) {
        const hay = (tag.getAttribute('data-kw') + ' ' + (tag.getAttribute('data-en') || '')).toLowerCase();
        const match = !term || hay.indexOf(term) >= 0;
        tag.style.display = match ? '' : 'none';
        if (match) { groupShown++; shown++; }
      });
      group.style.display = groupShown ? '' : 'none';
    });
    if (count) {
      count.textContent = term
        ? ('匹配 ' + shown + ' / ' + KEYWORDS.length + ' 个关键词')
        : ('共 ' + KEYWORDS.length + ' 个关键词（' + GROUPS.length + ' 个分类）');
    }
    let empty = cloud.querySelector('.kw-empty');
    if (!shown) {
      if (!empty) {
        empty = document.createElement('div');
        empty.className = 'kw-empty';
        empty.textContent = '没有匹配的关键词，换个词试试？';
        cloud.appendChild(empty);
      }
    } else if (empty) { empty.remove(); }
  }

  function init() {
    cloud = el('kwCloud');
    input = el('kwInput');
    count = el('kwCount');
    if (!cloud) return;
    render();
    if (input) input.addEventListener('input', function () { filter(input.value); });
  }

  root.BioKeywords = { init: init, GROUPS: GROUPS, KEYWORDS: KEYWORDS };
})(window);
