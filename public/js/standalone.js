// ============================================================
// 拍菜识谱 - 独立前端核心模块（无需服务器）
// 功能：数据库、AI识别、图片存储、设置管理
// V1.4 - 使用 Capacitor Preferences 插件，解决APP数据丢失问题
// ============================================================

// ---- Capacitor Preferences 存储方案 ----
// 使用 Capacitor Preferences 插件，专为APP设计，数据持久化
const Storage = {
  // 获取 Preferences 插件
  _prefs() {
    return Capacitor.Plugins.Preferences;
  },
  
  async get(key) {
    try {
      const { value } = await this._prefs().get({ key });
      return value;
    } catch (e) {
      console.warn('Storage get failed:', e);
      return null;
    }
  },
  
  async set(key, value) {
    try {
      await this._prefs().set({ key, value });
      console.log('Storage saved:', key, 'size:', value ? value.length : 0);
    } catch (e) {
      console.warn('Storage set failed:', e);
    }
  },
  
  async remove(key) {
    try {
      await this._prefs().remove({ key });
    } catch (e) {
      console.warn('Storage remove failed:', e);
    }
  }
};

// ---- 图片存储（SQLite - 兼容 APP WebView）----
const ImageStore = {
  async init() {
    if (DB.db) {
      DB.db.run("CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, image_data TEXT, thumb_data TEXT, updated_at INTEGER)");
    }
  },

  async save(id, imageDataBase64, thumbDataBase64) {
    if (!DB.db) throw new Error('Database not initialized');
    const stmt = DB.db.prepare("INSERT OR REPLACE INTO images (id, image_data, thumb_data, updated_at) VALUES (?, ?, ?, ?)");
    stmt.run([id, imageDataBase64, thumbDataBase64, Date.now()]);
    stmt.free();
    await DB._persist();
  },

  getImageURL(id) {
    if (!DB.db || !id) return '';
    const stmt = DB.db.prepare("SELECT image_data, thumb_data FROM images WHERE id = ?");
    stmt.bind([id]);
    if (stmt.step()) {
      const data = stmt.get();
      stmt.free();
      return data[0] || '';
    }
    stmt.free();
    return '';
  },

  getThumbURL(id) {
    if (!DB.db || !id) return '';
    const stmt = DB.db.prepare("SELECT thumb_data FROM images WHERE id = ?");
    stmt.bind([id]);
    if (stmt.step()) {
      const data = stmt.get();
      stmt.free();
      return data[0] || '';
    }
    stmt.free();
    return '';
  },

  async delete(id) {
    if (!DB.db) return;
    DB.db.run("DELETE FROM images WHERE id = ?", [id]);
    await DB._persist();
  }
};

// ---- 设置管理（Capacitor Preferences）----
const Settings = {
  async get() {
    const s = await Storage.get('paicai_settings');
    return s ? JSON.parse(s) : {};
  },
  
  async save(data) {
    const current = await this.get();
    const merged = { ...current, ...data };
    await Storage.set('paicai_settings', JSON.stringify(merged));
    return merged;
  },
  
  async getApiKey() { 
    const s = await this.get();
    return s.apiKey || ''; 
  },
  
  async getBaseUrl() { 
    const s = await this.get();
    return s.baseUrl || 'https://api.openai.com/v1'; 
  },
  
  async getModel() { 
    const s = await this.get();
    return s.model || 'gpt-4o'; 
  },
  
  async hasKey() { 
    const k = await this.getApiKey();
    return !!k && k !== 'sk-your-api-key-here'; 
  }
};

// ---- 数据库（sql.js + Capacitor Preferences）----
const DB = {
  sql: null,
  db: null,

  async init() {
    const SQL = await initSqlJs({
      locateFile: (file) => '/js/' + file
    });

    // 从 Capacitor Preferences 加载数据库
    const saved = await Storage.get('paicai_db');
    if (saved) {
      try {
        // 分块处理，避免大数据时栈溢出
        const binary = atob(saved);
        const buf = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          buf[i] = binary.charCodeAt(i);
        }
        this.db = new SQL.Database(buf);
        console.log('数据库加载成功，大小:', saved.length);
      } catch (e) {
        console.warn('加载数据库失败，创建新数据库:', e);
        this.db = new SQL.Database();
      }
    } else {
      console.log('无保存的数据库，创建新数据库');
      this.db = new SQL.Database();
    }

    this.sql = SQL;
    this._createTables();
    this._autoSave();
  },

  _createTables() {
    this.db.run("CREATE TABLE IF NOT EXISTS dishes (id TEXT PRIMARY KEY, name TEXT NOT NULL, image_id TEXT, ingredients TEXT NOT NULL, steps TEXT NOT NULL DEFAULT '[]', tags TEXT NOT NULL DEFAULT '[]', difficulty INTEGER DEFAULT 3, is_healthy INTEGER DEFAULT 0, health_reason TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)");
    this.db.run("CREATE TABLE IF NOT EXISTS shopping_lists (id TEXT PRIMARY KEY, name TEXT NOT NULL, items TEXT NOT NULL DEFAULT '[]', created_at DATETIME DEFAULT CURRENT_TIMESTAMP, is_completed INTEGER DEFAULT 0)");
    this.db.run("CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, image_data TEXT, thumb_data TEXT, updated_at INTEGER)");
    this._persist();
  },

  async _persist() {
    try {
      const data = this.db.export();
      // 分块处理，避免大数据时栈溢出
      let binary = '';
      const chunkSize = 8192;
      for (let i = 0; i < data.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, data.subarray(i, Math.min(i + chunkSize, data.length)));
      }
      const buf = btoa(binary);
      await Storage.set('paicai_db', buf);
      console.log('数据库已保存，大小:', buf.length);
    } catch (e) {
      console.warn('数据库保存失败:', e);
    }
  },

  _autoSave() {
    // 每3秒自动保存
    setInterval(() => {
      this._persist();
    }, 3000);
    
    // 页面关闭前保存
    window.addEventListener('beforeunload', () => {
      this._persist();
    });
    
    // 页面隐藏时保存（切换APP、锁屏等）
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._persist();
      }
    });
    
    // APP 进入后台时保存（Capacitor 事件）
    if (Capacitor && Capacitor.Plugins && Capacitor.Plugins.App) {
      Capacitor.Plugins.App.addListener('appStateChange', (state) => {
        if (!state.isActive) {
          this._persist();
          console.log('APP 进入后台，数据已保存');
        }
      });
    }
  },

  async _run(sql, params) {
    this.db.run(sql, params || []);
    await this._persist();
  },

  _get(sql, params) {
    const stmt = this.db.prepare(sql);
    if (params && params.length) stmt.bind(params);
    if (stmt.step()) {
      const cols = stmt.getColumnNames();
      const vals = stmt.get();
      const obj = {};
      cols.forEach((c, i) => obj[c] = vals[i]);
      stmt.free();
      return obj;
    }
    stmt.free();
    return null;
  },

  _all(sql, params) {
    const results = [];
    const stmt = this.db.prepare(sql);
    if (params && params.length) stmt.bind(params);
    while (stmt.step()) {
      const cols = stmt.getColumnNames();
      const vals = stmt.get();
      const obj = {};
      cols.forEach((c, i) => obj[c] = vals[i]);
      results.push(obj);
    }
    stmt.free();
    return results;
  },

  _formatDish(row) {
    return {
      ...row,
      ingredients: JSON.parse(row.ingredients || '[]'),
      steps: JSON.parse(row.steps || '{"steps":[],"tips":[]}'),
      tags: JSON.parse(row.tags || '[]'),
      is_healthy: !!row.is_healthy,
      health_reason: row.health_reason || '',
      image_path: row.image_id ? ImageStore.getImageURL(row.image_id) : '',
      thumbnail_path: row.image_id ? ImageStore.getThumbURL(row.image_id) : ''
    };
  },

  _formatList(row) {
    return { ...row, items: JSON.parse(row.items || '[]'), is_completed: !!row.is_completed };
  },

  async saveDish(data) {
    const id = 'dish_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    await this._run(
      'INSERT INTO dishes (id, name, image_id, ingredients, steps, tags, difficulty, is_healthy, health_reason) VALUES (?,?,?,?,?,?,?,?,?)',
      [id, data.dishName, data.imageId, JSON.stringify(data.ingredients || []),
       JSON.stringify({ steps: data.steps || [], tips: data.tips || [] }),
       JSON.stringify(data.tags || []), data.difficulty || 3,
       data.isHealthy ? 1 : 0, data.healthReason || '']
    );
    return this._formatDish(this._get('SELECT * FROM dishes WHERE id = ?', [id]));
  },

  getDishes(params = {}) {
    let sql = 'SELECT * FROM dishes';
    const conditions = [], vals = [];
    if (params.tag) { conditions.push('tags LIKE ?'); vals.push('%' + params.tag + '%'); }
    if (params.search) { conditions.push('name LIKE ?'); vals.push('%' + params.search + '%'); }
    if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
    sql += ' ORDER BY created_at DESC';
    if (params.limit) { sql += ' LIMIT ' + parseInt(params.limit); }
    return this._all(sql, vals).map(r => this._formatDish(r));
  },

  getDish(id) {
    const row = this._get('SELECT * FROM dishes WHERE id = ?', [id]);
    return row ? this._formatDish(row) : null;
  },

  async deleteDish(id) {
    const row = this._get('SELECT image_id FROM dishes WHERE id = ?', [id]);
    if (row && row.image_id) await ImageStore.delete(row.image_id);
    await this._run('DELETE FROM dishes WHERE id = ?', [id]);
  },

  recommend(count, tag) {
    const n = Math.min(parseInt(count) || 3, 10);
    let sql2 = 'SELECT * FROM dishes';
    const params2 = [];
    if (tag) { sql2 += ' WHERE tags LIKE ?'; params2.push('%' + tag + '%'); }
    const all = this._all(sql2, params2).map(r => this._formatDish(r));
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    return all.slice(0, n);
  },

  getTags() {
    const dishes = this._all('SELECT tags FROM dishes');
    const tagSet = new Set();
    dishes.forEach(d => { try { JSON.parse(d.tags).forEach(t => tagSet.add(t)); } catch {} });
    return [...tagSet].sort();
  },

  async createShoppingList(data) {
    const dishIds = data.dishIds || [];
    if (!dishIds.length) throw new Error('请至少选择一个菜品');

    const placeholders = dishIds.map(() => '?').join(',');
    const dishes = this._all('SELECT * FROM dishes WHERE id IN (' + placeholders + ')', dishIds);

    const ingredientMap = {};
    dishes.forEach(dish => {
      const ingredients = JSON.parse(dish.ingredients || '[]');
      ingredients.forEach(ing => {
        const key = (ing.name || '').trim();
        if (!key) return;
        if (!ingredientMap[key]) ingredientMap[key] = { name: key, amounts: [], dishes: [] };
        ingredientMap[key].amounts.push(ing.amount || '适量');
        ingredientMap[key].dishes.push(dish.name);
      });
    });

    const items = Object.values(ingredientMap).map(item => {
      const parsed = item.amounts.map(a => {
        const m = a.match(/^([\d.]+)\s*(.+)$/);
        if (m) return { num: parseFloat(m[1]), unit: m[2], raw: a };
        return { num: 0, unit: a, raw: a };
      });
      const byUnit = {};
      parsed.forEach(p => { if (!byUnit[p.unit]) byUnit[p.unit] = 0; byUnit[p.unit] += p.num; });
      const merged = Object.entries(byUnit).map(([unit, num]) => num > 0 ? num + unit : unit);
      return { name: item.name, amount: merged.join(' + ') || '适量', fromDishes: [...new Set(item.dishes)], checked: false };
    });

    const id = 'list_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    await this._run('INSERT INTO shopping_lists (id, name, items) VALUES (?,?,?)',
      [id, data.name || '购物清单', JSON.stringify(items)]);
    return this._formatList(this._get('SELECT * FROM shopping_lists WHERE id = ?', [id]));
  },

  getShoppingLists() {
    return this._all('SELECT * FROM shopping_lists ORDER BY created_at DESC').map(r => this._formatList(r));
  },

  getShoppingList(id) {
    const row = this._get('SELECT * FROM shopping_lists WHERE id = ?', [id]);
    return row ? this._formatList(row) : null;
  },

  async updateShoppingList(id, data) {
    if (data.items !== undefined) await this._run('UPDATE shopping_lists SET items = ? WHERE id = ?', [JSON.stringify(data.items), id]);
    if (data.is_completed !== undefined) await this._run('UPDATE shopping_lists SET is_completed = ? WHERE id = ?', [data.is_completed ? 1 : 0, id]);
    return this._formatList(this._get('SELECT * FROM shopping_lists WHERE id = ?', [id]));
  },

  async deleteShoppingList(id) {
    await this._run('DELETE FROM shopping_lists WHERE id = ?', [id]);
  }
};

// ---- AI 识别模块 ----
const AI = {
  async call(messages) {
    const apiKey = await Settings.getApiKey();
    const baseUrl = await Settings.getBaseUrl();
    const model = await Settings.getModel();
    if (!apiKey || apiKey === 'sk-your-api-key-here') {
      throw new Error('请先在设置中配置 API Key');
    }
    const resp = await fetch(baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
      body: JSON.stringify({ model, messages, max_tokens: 2000, temperature: 0.3 })
    });
    if (!resp.ok) {
      const err = await resp.text();
      throw new Error('AI API 调用失败 (' + resp.status + '): ' + err.slice(0, 200));
    }
    const data = await resp.json();
    return data.choices[0].message.content;
  },

  async testConnection() {
    const apiKey = await Settings.getApiKey();
    const baseUrl = await Settings.getBaseUrl();
    const model = await Settings.getModel();
    if (!apiKey || apiKey === 'sk-your-api-key-here') {
      return { success: false, error: '未配置 API Key' };
    }
    try {
      const resp = await fetch(baseUrl + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: '请回复 OK' }], max_tokens: 5 }),
        signal: AbortSignal.timeout(10000)
      });
      if (resp.ok) {
        return { success: true, model };
      } else {
        const err = await resp.text();
        return { success: false, error: err.slice(0, 200) };
      }
    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  async recognizeImage(file) {
    const { imageData, thumbData } = await this._compressImage(file);
    const base64 = await this._fileToBase64(imageData);
    const imageId = 'img_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);

    const imageDataURL = await this._blobToBase64(imageData);
    const thumbDataURL = await this._blobToBase64(thumbData);
    await ImageStore.save(imageId, imageDataURL, thumbDataURL);

    const recognizePrompt = '请识别这张图片中的菜品，返回以下 JSON 格式（只返回 JSON，不要其他文字）：\n{\n  "dish_name": "菜品中文名称",\n  "ingredients": [\n    {"name": "食材名称", "amount": "用量，必须包含重量（如：面条300克、青椒1根（约80克）、鸡肉200克）"}\n  ],\n  "tags": ["标签1", "标签2"],\n  "difficulty": 3,\n  "is_healthy": true,\n  "health_reason": "说明原因，如：高蛋白、低脂、低碳水、慢碳水"\n}\n\n重要规则：\n1. 所有食材必须给出具体重量，禁止用"适量"、"少许"等模糊词汇\n2. 格式：数量+重量，如"2个（约100克）"、"1根（约80克）"、"300克"\n3. 主食类（面条、米饭等）：约300克/人份\n4. 蔬菜类：单条约80-100克\n5. 肉类：约150-200克\n6. 调料类：约10-20克\n\n健康饮食判断标准（适合健身）：\n- is_healthy: 是否满足以下至少2项：低脂、低碳水、高蛋白、慢碳水（低GI）\n- health_reason: 简要说明符合哪些标准\n\n标签可选值：荤菜、素菜、汤、凉菜、主食、海鲜、面食、小吃、甜品、家常、川菜、粤菜、湘菜、西餐、日料\n难度 1-5（1最简单，5最复杂）';

    const recognizeResult = await this.call([{
      role: 'user',
      content: [
        { type: 'text', text: recognizePrompt },
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + base64 } }
      ]
    }]);

    let dishInfo;
    try {
      const jsonMatch = recognizeResult.match(/\{[\s\S]*\}/);
      dishInfo = JSON.parse(jsonMatch ? jsonMatch[0] : recognizeResult);
    } catch { throw new Error('AI 返回格式异常，请重试'); }

    if (dishInfo.ingredients && dishInfo.ingredients.length > 0) {
      dishInfo.ingredients = dishInfo.ingredients.map(ing => {
        const amount = ing.amount || '';
        if (amount.includes('克')) return ing;
        const name = ing.name || '';
        let defaultWeight = '';
        if (name.includes('面条') || name.includes('米饭') || name.includes('粉')) {
          defaultWeight = '300克';
        } else if (name.includes('鸡') || name.includes('猪') || name.includes('牛') || name.includes('羊') || name.includes('肉')) {
          defaultWeight = '150克';
        } else if (name.includes('鱼') || name.includes('虾') || name.includes('蟹') || name.includes('海鲜')) {
          defaultWeight = '200克';
        } else if (name.includes('油') || name.includes('盐') || name.includes('酱') || name.includes('醋') || name.includes('糖') || name.includes('料酒') || name.includes('葱') || name.includes('姜') || name.includes('蒜')) {
          defaultWeight = '10克';
        } else {
          defaultWeight = '100克';
        }
        if (amount && amount !== '适量' && amount !== '少许') {
          ing.amount = amount + '（约' + defaultWeight + '）';
        } else {
          ing.amount = defaultWeight;
        }
        return ing;
      });
    }

    const stepsPrompt = '请为菜品"' + dishInfo.dish_name + '"提供经典做法步骤，返回以下 JSON 格式（只返回 JSON，不要其他文字）：\n{\n  "steps": [\n    {"step": 1, "description": "步骤描述"},\n    {"step": 2, "description": "步骤描述"}\n  ],\n  "tips": ["烹饪小贴士1", "烹饪小贴士2"]\n}';

    let stepsData = { steps: [], tips: [] };
    try {
      const stepsResult = await this.call([{ role: 'user', content: stepsPrompt }]);
      const stepsMatch = stepsResult.match(/\{[\s\S]*\}/);
      stepsData = JSON.parse(stepsMatch ? stepsMatch[0] : stepsResult);
    } catch { console.error('获取做法失败'); }

    return {
      imageId,
      imagePath: imageDataURL,
      thumbnailPath: thumbDataURL,
      dishName: dishInfo.dish_name,
      ingredients: dishInfo.ingredients || [],
      steps: stepsData.steps || [],
      tips: stepsData.tips || [],
      tags: dishInfo.tags || [],
      difficulty: dishInfo.difficulty || 3,
      isHealthy: dishInfo.is_healthy || false,
      healthReason: dishInfo.health_reason || ''
    };
  },

  async _compressImage(file) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        const MAX = 1024;
        if (w > MAX || h > MAX) {
          if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
          else { w = Math.round(w * MAX / h); h = MAX; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        canvas.toBlob((blob) => {
          const tc = document.createElement('canvas');
          const size = 300;
          tc.width = size; tc.height = size;
          const ctx = tc.getContext('2d');
          const min = Math.min(img.width, img.height);
          const sx = (img.width - min) / 2, sy = (img.height - min) / 2;
          ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
          tc.toBlob((thumbBlob) => {
            resolve({ imageData: blob, thumbData: thumbBlob });
          }, 'image/jpeg', 0.7);
        }, 'image/jpeg', 0.8);
      };
      img.src = URL.createObjectURL(file);
    });
  },

  _fileToBase64(blob) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result.split(',')[1];
        resolve(base64);
      };
      reader.readAsDataURL(blob);
    });
  },

  _blobToBase64(blob) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  }
};

// ---- 前端 API ----
var API = {
  async recognize(formData) {
    const file = formData.get('image');
    if (!file) throw new Error('请上传图片');
    return AI.recognizeImage(file);
  },
  async saveDish(data) {
    return DB.saveDish(data);
  },
  async getDishes(params = '') {
    const urlParams = new URLSearchParams(params);
    const p = {};
    if (urlParams.get('tag')) p.tag = urlParams.get('tag');
    if (urlParams.get('search')) p.search = urlParams.get('search');
    if (urlParams.get('limit')) p.limit = urlParams.get('limit');
    if (urlParams.get('offset')) p.offset = urlParams.get('offset');
    return DB.getDishes(p);
  },
  async getDish(id) {
    const d = DB.getDish(id);
    if (!d) throw new Error('not found');
    return d;
  },
  async deleteDish(id) {
    DB.deleteDish(id);
  },
  async recommend(count, tag) {
    return DB.recommend(count, tag);
  },
  async getTags() {
    return DB.getTags();
  },
  async createShoppingList(data) {
    return DB.createShoppingList(data);
  },
  async getShoppingLists() {
    return DB.getShoppingLists();
  },
  async getShoppingList(id) {
    const l = DB.getShoppingList(id);
    if (!l) throw new Error('not found');
    return l;
  },
  async updateShoppingList(id, data) {
    return DB.updateShoppingList(id, data);
  },
  async deleteShoppingList(id) {
    DB.deleteShoppingList(id);
  },
  async getStats() {
    const dishes = DB.getDishes();
    const lists = DB.getShoppingLists();
    return {
      dishCount: dishes.length,
      listCount: lists.length,
      recentDish: dishes.length > 0 ? dishes[0] : null
    };
  },
  async getSettings() {
    const k = await Settings.getApiKey();
    return {
      apiKey: k.length > 8 ? k.slice(0, 4) + '****' + k.slice(-4) : k,
      hasKey: await Settings.hasKey(),
      baseUrl: await Settings.getBaseUrl(),
      model: await Settings.getModel()
    };
  },
  async saveSettings(data) {
    if (data.apiKey && !data.apiKey.includes('****')) {
      await Settings.save({ apiKey: data.apiKey });
    }
    if (data.baseUrl) await Settings.save({ baseUrl: data.baseUrl });
    if (data.model) await Settings.save({ model: data.model });
    return { success: true };
  },
  async testConnection() {
    return AI.testConnection();
  }
};

// ---- 初始化 ----
async function initApp() {
  try {
    await DB.init();
    await ImageStore.init();
    console.log('独立模式初始化完成 (V1.4 - Capacitor Preferences 持久化)');
  } catch (e) {
    console.error('初始化失败:', e);
    document.body.innerHTML = '<div style="padding:40px;text-align:center"><h2>初始化失败</h2><p>' + e.message + '</p></div>';
  }
}

initApp();
