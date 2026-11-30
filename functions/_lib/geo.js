// functions/_lib/geo.js —— 把经纬度翻成「省 市 区 路」
// 用 OpenStreetMap 的 Nominatim（免费、不用 key），结果写 geo_cache 表缓存 30 天。
// 拿不到就返回空串，界面退回展示 IP 城市。

const CACHE_DAYS = 30;
const CN_PROV = {
  Sichuan: '四川省', Guangdong: '广东省', Beijing: '北京市', Shanghai: '上海市', Zhejiang: '浙江省',
  Jiangsu: '江苏省', Hubei: '湖北省', Hunan: '湖南省', Henan: '河南省', Shandong: '山东省',
  Shaanxi: '陕西省', Chongqing: '重庆市', Tianjin: '天津市', Fujian: '福建省', Anhui: '安徽省',
  Jiangxi: '江西省', Hebei: '河北省', Shanxi: '山西省', Liaoning: '辽宁省', Jilin: '吉林省',
  Heilongjiang: '黑龙江省', Yunnan: '云南省', Guizhou: '贵州省', Guangxi: '广西', Gansu: '甘肃省',
  Qinghai: '青海省', Ningxia: '宁夏', Xinjiang: '新疆', Tibet: '西藏', 'Inner Mongolia': '内蒙古', Hainan: '海南省',
};
const CN_CITY = {
  Chengdu: '成都市', Mianyang: '绵阳市', Beijing: '北京市', Shanghai: '上海市', Guangzhou: '广州市',
  Shenzhen: '深圳市', Hangzhou: '杭州市', Nanjing: '南京市', Wuhan: '武汉市', Changsha: '长沙市',
  Zhengzhou: '郑州市', Jinan: '济南市', "Xi'an": '西安市', Chongqing: '重庆市', Tianjin: '天津市',
  Suzhou: '苏州市', Ningbo: '宁波市', Qingdao: '青岛市', Xiamen: '厦门市', Kunming: '昆明市',
  Guiyang: '贵阳市', Nanning: '南宁市', Haikou: '海口市', Lanzhou: '兰州市', Xining: '西宁市',
  Yinchuan: '银川市', Urumqi: '乌鲁木齐市', Lhasa: '拉萨市', Hohhot: '呼和浩特市', Shenyang: '沈阳市',
  Changchun: '长春市', Harbin: '哈尔滨市', Shijiazhuang: '石家庄市', Taiyuan: '太原市', Hefei: '合肥市',
  Nanchang: '南昌市', Fuzhou: '福州市', Guilin: '桂林市', Deyang: '德阳市', Leshan: '乐山市', Nanchong: '南充市',
};
export function zhPlaceName(region, city) {
  return [zh(region, CN_PROV), zh(city, CN_CITY)].filter(Boolean).join(' ');
}

function zh(name, map) {
  if (!name) return '';
  return map[name] || name;
}


function cacheKey(lat, lng) {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

function compose(address) {
  if (!address) return '';
  const parts = [
    address.state || address.province,
    address.city || address.town || address.county,
    address.city_district || address.district || address.suburb || address.borough,
    address.road || address.neighbourhood || address.quarter,
  ].filter(Boolean);
  return [...new Set(parts)].join(' ');
}

export async function reverseLabel(env, lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  const key = cacheKey(lat, lng);
  try {
    const row = await env.exam_db.prepare('SELECT label, created_at FROM geo_cache WHERE key = ?').bind(key).first();
    if (row && row.label) {
      const age = Date.now() - new Date(row.created_at).getTime();
      if (Number.isFinite(age) && age < CACHE_DAYS * 86400_000) return row.label;
    }
  } catch {
    /* 表还没建就直接走网络 */
  }

  let label = '';
  try {
    const url =
      'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=zh-CN' +
      `&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3500),
      headers: {
        'User-Agent': 'datum-admin/1.0 (exam quiz admin console)',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
    });
    if (res.ok) {
      const data = await res.json();
      label = compose(data && data.address);
      if (!label && data && data.display_name) label = String(data.display_name).slice(0, 60);
    }
  } catch {
    return '';
  }
  if (!label) return '';
  try {
    await env.exam_db
      .prepare('INSERT OR REPLACE INTO geo_cache (key, label, raw, created_at) VALUES (?, ?, ?, ?)')
      .bind(key, label, '', new Date().toISOString())
      .run();
  } catch {
    /* 缓存失败不影响返回 */
  }
  return label;
}

/** 先从已有的 city/region 拼，位置精度不够时再逆地理解析（最多解析 limit 个不同坐标） */
export async function placeFor(env, row, budget) {
  const cf = [zh(row.region, CN_PROV), zh(row.city, CN_CITY)].filter(Boolean).join(' ');
  if (Number.isFinite(row.lat) && Number.isFinite(row.lng) && budget.left > 0) {
    budget.left -= 1;
    const precise = await reverseLabel(env, row.lat, row.lng);
    if (precise) return { label: precise, src: row.geo_src === 'gps' ? 'gps' : 'ip', accurate: row.geo_src === 'gps' };
  }
  if (cf) return { label: cf, src: 'ip', accurate: false };
  if (row.country) return { label: String(row.country), src: 'ip', accurate: false };
  return { label: '', src: '', accurate: false };
}
