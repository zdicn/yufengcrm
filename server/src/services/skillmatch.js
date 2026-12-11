'use strict';

// 服务项 → 需要的能力标签（覆盖平台 26 个服务项）
const ITEM_SKILLS = {
  LOGO: ['LOGO', '品牌策略', 'Illustrator'],
  POSTER: ['海报设计', '版式设计', 'Photoshop'],
  VI: ['VI系统', '品牌策略', 'Illustrator'],
  PACK: ['包装设计', '印刷工艺', 'Illustrator'],
  XLS: ['Excel美化', '数据整理', 'WPS'],
  'XLS-POLISH': ['Excel美化', '数据整理', '图表制作'],
  PPT: ['PPT定制', '版式设计', 'WPS'],
  'PPT-POLISH': ['PPT定制', '信息图', 'WPS'],
  ECMAIN: ['电商主图', '产品精修', 'Photoshop'],
  ECDETAIL: ['详情页设计', '卖点梳理', 'Photoshop'],
  AMZ: ['Amazon A+', '跨境合规', '电商主图'],
  SOCIAL: ['海报设计', '社交媒体', 'Photoshop'],
  DATA: ['数据整理', '数据清洗', 'Excel美化'],
  'DATA-REPORT': ['数据可视化', '图表制作', 'Excel美化'],
  'DATA-VIZ': ['数据可视化', '信息图', 'Figma'],
  BRAND: ['品牌全案', '品牌策略', 'VI系统'],
  OFFICE: ['办公文档', 'PPT定制', 'Excel美化'],
  BROCHURE: ['画册设计', '版式设计', 'InDesign'],
  MENU: ['菜单设计', '版式设计', 'Illustrator'],
  XBANNER: ['海报设计', '版式设计', 'Photoshop'],
  SIGN: ['导视系统', '展陈设计', 'Illustrator'],
  ILLUS: ['插画', 'Procreate', 'IP形象'],
  IP: ['IP形象', '插画', 'Illustrator'],
  MEDIA: ['视频剪辑', '短视频', '剪映'],
  H5: ['H5设计', 'UI设计', 'Figma'],
  UI: ['UI设计', '交互设计', 'Figma'],
};

const CATEGORY_SKILLS = {
  PL: ['Photoshop'],
  VI: ['品牌策略'],
  EC: ['电商主图'],
  DATA: ['数据可视化'],
};

function required(itemCode, categoryCode) {
  return ITEM_SKILLS[String(itemCode || '')] || CATEGORY_SKILLS[String(categoryCode || '')] || [];
}

function splitSkills(text) {
  return String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function match(skillsText, itemCode, categoryCode) {
  const need = required(itemCode, categoryCode);
  if (!need.length) return { match_count: 0, match_skills: [], required_skills: [] };
  const own = splitSkills(skillsText);
  const hit = need.filter((s) => own.includes(s));
  return { match_count: hit.length, match_skills: hit, required_skills: need };
}

module.exports = { ITEM_SKILLS, CATEGORY_SKILLS, required, splitSkills, match };
