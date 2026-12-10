export interface ProvinceWeatherInfo {
  provincia: string;
  capital: string;
  zona: string;
  latitude: number;
  longitude: number;
  temperatura_c: number | null;
  sensacao_c: number | null;
  humidade_pct: number | null;
  precipitacao_mm: number;
  chuva_mm: number;
  nuvens_pct: number | null;
  pressao_hpa: number | null;
  vento_kmh: number | null;
  weather_code: number;
  temp_max_c: number | null;
  temp_min_c: number | null;
  chuva_prev_3dias_mm: number;
  uv_max: number | null;
  atualizado_em: string;
  fonte: string;
}

export const ANGOLA_PROVINCIAS_META = [
  { nome: 'Bengo', capital: 'Caxito', lat: -8.5785, lon: 13.6642, zona: 'Litoral Norte / Sub-Húmido', vocacao: 'Banana, Mandioca, Hortícolas & Manga' },
  { nome: 'Benguela', capital: 'Benguela', lat: -12.5763, lon: 13.4055, zona: 'Litoral Centro / Semi-Árido', vocacao: 'Cana-de-Açúcar, Irrigação & Caprinos' },
  { nome: 'Bié', capital: 'Cuito', lat: -12.3833, lon: 16.9333, zona: 'Planalto Central / Húmido', vocacao: 'Milho, Feijão, Arroz & Batata-Rena' },
  { nome: 'Cabinda', capital: 'Cabinda', lat: -5.5500, lon: 12.2000, zona: 'Tropical Húmido Equatorial', vocacao: 'Cacau, Café, Palmar & Mandioca' },
  { nome: 'Cuando Cubango', capital: 'Menongue', lat: -14.6585, lon: 17.6910, zona: 'Sudeste / Savana Seca', vocacao: 'Pecuária Bovina, Massango & Mel' },
  { nome: 'Cuanza Norte', capital: 'Ndalatando', lat: -9.2978, lon: 14.9116, zona: 'Sub-Planalto / Café', vocacao: 'Café Robusta, Palmar & Fruticultura' },
  { nome: 'Cuanza Sul', capital: 'Sumbe', lat: -11.2061, lon: 13.8437, zona: 'Litoral & Encosta Centro', vocacao: 'Café, Amendoim, Bovinos & Grãos' },
  { nome: 'Cunene', capital: 'Ondjiva', lat: -17.0667, lon: 15.7333, zona: 'Sul / Semi-Árido Pastoril', vocacao: 'Pecuária Extensiva, Massambala & Rega' },
  { nome: 'Huambo', capital: 'Huambo', lat: -12.7761, lon: 15.7392, zona: 'Planalto Central / Cereais', vocacao: 'Milho, Batata, Trigo, Feijão & Soja' },
  { nome: 'Huíla', capital: 'Lubango', lat: -14.9172, lon: 13.4925, zona: 'Planalto Sul / Hortofrutícola', vocacao: 'Bovinos, Lácteos, Morango & Batata' },
  { nome: 'Luanda', capital: 'Luanda', lat: -8.8390, lon: 13.2894, zona: 'Litoral / Metropolitano', vocacao: 'Estufas, Avicultura & Agroindústria' },
  { nome: 'Lunda Norte', capital: 'Dundo', lat: -7.3800, lon: 20.8347, zona: 'Nordeste / Tropical Húmido', vocacao: 'Mandioca, Milho, Arroz & Piscicultura' },
  { nome: 'Lunda Sul', capital: 'Saurimo', lat: -9.6608, lon: 20.3916, zona: 'Leste / Savana Húmida', vocacao: 'Mandioca, Feijão, Amendoim & Mel' },
  { nome: 'Malanje', capital: 'Malanje', lat: -9.5402, lon: 16.3410, zona: 'Planalto Norte / Mandioca & Milho', vocacao: 'Cana-de-Açúcar, Milho, Mandioca & Arroz' },
  { nome: 'Moxico', capital: 'Luena', lat: -11.7833, lon: 19.9167, zona: 'Leste / Bacia Zambeze', vocacao: 'Arroz, Mel, Mandioca & Piscicultura' },
  { nome: 'Namibe', capital: 'Moçâmedes', lat: -15.1961, lon: 12.1522, zona: 'Litoral Desértico / Oásis', vocacao: 'Tomate, Cebola, Azeitona & Caprinos' },
  { nome: 'Uíge', capital: 'Uíge', lat: -7.6087, lon: 15.0613, zona: 'Norte / Tropical Café & Cacao', vocacao: 'Café, Banana, Feijão & Jinguba' },
  { nome: 'Zaire', capital: 'Mbanza Kongo', lat: -6.2670, lon: 14.2401, zona: 'Norte / Sub-Equatorial', vocacao: 'Palmar, Mandioca, Citrino & Pesca' },
];

export function describeWmoCode(code: number): { label: string; kind: 'sun' | 'cloud' | 'rain' | 'storm' | 'fog' } {
  if (code === 0) return { label: 'Céu Limpo', kind: 'sun' };
  if (code === 1 || code === 2) return { label: 'Poucas Nuvens', kind: 'sun' };
  if (code === 3) return { label: 'Nublado', kind: 'cloud' };
  if (code === 45 || code === 48) return { label: 'Nevoeiro', kind: 'fog' };
  if (code >= 51 && code <= 67) return { label: 'Chuva / Aguaceiros', kind: 'rain' };
  if (code >= 80 && code <= 82) return { label: 'Chuva Moderada/Forte', kind: 'rain' };
  if (code >= 95) return { label: 'Trovoada / Tempestade', kind: 'storm' };
  return { label: 'Variável', kind: 'cloud' };
}

export function getAgronomicAdvice(w: ProvinceWeatherInfo): { level: 'ok' | 'alerta' | 'critico'; text: string } {
  const rain = Number(w.chuva_prev_3dias_mm || 0);
  const temp = Number(w.temperatura_c ?? 24);
  const wind = Number(w.vento_kmh ?? 10);
  const hum = Number(w.humidade_pct ?? 55);

  if (w.weather_code >= 95 || rain >= 30) {
    return { level: 'critico', text: `Chuva intensa prevista (${rain}mm em 3d). Suspender pulverização e reforçar drenagem.` };
  }
  if (wind >= 28) {
    return { level: 'alerta', text: `Vento forte (${wind} km/h). Evitar aplicação foliar de defensivos.` };
  }
  if (temp >= 33 && hum <= 42) {
    return { level: 'alerta', text: `Stress térmico/seco (${temp}°C, ${hum}% hum.). Ativar irrigação em horas frescas.` };
  }
  if (rain >= 8) {
    return { level: 'ok', text: `Humidade favorável com chuva moderada (${rain}mm). Reduzir rega mecânica.` };
  }
  return { level: 'ok', text: `Condições estáveis (${temp}°C, ${hum}% hum.) para manejo de campo e sementeira.` };
}

export async function fetchAllAngolaWeatherLive(): Promise<{ updatedAt: string; source: string; provinces: ProvinceWeatherInfo[] }> {
  try {
    const res = await fetch('/api/agro/weather');
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.provinces) && json.provinces.length > 0) {
        return json;
      }
    }
  } catch {}

  const lats = ANGOLA_PROVINCIAS_META.map(p => p.lat).join(',');
  const lons = ANGOLA_PROVINCIAS_META.map(p => p.lon).join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,cloud_cover,surface_pressure,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,uv_index_max&forecast_days=3&timezone=Africa%2FLuanda`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const raw = await r.json();
  const list = Array.isArray(raw) ? raw : [raw];
  return {
    updatedAt: new Date().toISOString(),
    source: 'Open-Meteo Direto',
    provinces: ANGOLA_PROVINCIAS_META.map((prov, idx) => {
      const item = list[idx] || {};
      const cur = item.current || {};
      const daily = item.daily || {};
      return {
        provincia: prov.nome,
        capital: prov.capital,
        zona: prov.zona,
        latitude: prov.lat,
        longitude: prov.lon,
        temperatura_c: cur.temperature_2m ?? null,
        sensacao_c: cur.apparent_temperature ?? null,
        humidade_pct: cur.relative_humidity_2m ?? null,
        precipitacao_mm: cur.precipitation ?? 0,
        chuva_mm: cur.rain ?? 0,
        nuvens_pct: cur.cloud_cover ?? null,
        pressao_hpa: cur.surface_pressure ?? null,
        vento_kmh: cur.wind_speed_10m ?? null,
        weather_code: cur.weather_code ?? 0,
        temp_max_c: Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[0] : null,
        temp_min_c: Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[0] : null,
        chuva_prev_3dias_mm: Array.isArray(daily.precipitation_sum)
          ? Math.round(daily.precipitation_sum.reduce((s: number, v: any) => s + Number(v || 0), 0) * 10) / 10
          : 0,
        uv_max: Array.isArray(daily.uv_index_max) ? daily.uv_index_max[0] : null,
        atualizado_em: cur.time || new Date().toISOString(),
        fonte: 'Open-Meteo Direto'
      };
    })
  };
}
