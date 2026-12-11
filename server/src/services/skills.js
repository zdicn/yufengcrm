'use strict';

// 设计师技能目录：按业务线分组，覆盖平台全部服务项
const CATALOG = [
  {
    category: '品牌与平面',
    items: ['品牌策略', 'LOGO', 'VI系统', '品牌全案', '包装设计', '印刷工艺', '版式设计', '海报设计', '画册设计', '菜单设计', '物料延展', '字体设计', '插画', 'IP形象', 'Photoshop', 'Illustrator', 'InDesign', 'CorelDRAW', 'Procreate', 'Figma'],
  },
  {
    category: '电商与跨境',
    items: ['电商主图', '详情页设计', '电商首页', 'SKU图', '场景图', '产品精修', '卖点梳理', 'Amazon A+', 'Shopify', '跨境合规', '多语言排版', '社交媒体', '小红书/抖音', 'Photoshop', 'Illustrator', 'Cinema 4D', 'KeyShot'],
  },
  {
    category: '文档与数据',
    items: ['PPT定制', '信息图', '年报设计', '办公文档', 'Excel美化', '数据整理', '数据清洗', '透视表', '图表制作', '数据可视化', 'WPS', 'PowerPoint', 'InDesign'],
  },
  {
    category: '视频与动效',
    items: ['短视频', '视频剪辑', 'MG动画', '三维渲染', '调色', '字幕', '动效设计', 'After Effects', 'Premiere', '剪映', 'DaVinci Resolve', 'Cinema 4D', 'Blender'],
  },
  {
    category: '空间与展陈',
    items: ['展陈设计', '美陈设计', '导视系统', '门头招牌', '效果图', '空间设计', 'AutoCAD', 'SketchUp', '3ds Max', 'Rhino', 'Enscape', 'V-Ray', 'KeyShot'],
  },
  {
    category: '开发与前端',
    items: ['H5设计', 'UI设计', '交互设计', '响应式设计', '微信小程序', 'HTML/CSS', 'JavaScript', 'Vue', 'React', 'Node.js', 'Python', 'PHP', 'uni-app', 'SEO', 'API对接', 'AI应用', 'Figma', 'Axure'],
  },
  {
    category: '业务与交付',
    items: ['需求梳理', '报价测算', '项目管理', '排期协调', '加急交付', '质检校对', '售后处理', '合同发票', '跨境沟通', '英语读写', '日语/德语', '保密合规', '素材授权'],
  },
];

function all() {
  return CATALOG;
}

function valid(tag) {
  return CATALOG.some((g) => g.items.includes(tag));
}

module.exports = { CATALOG, all, valid };
