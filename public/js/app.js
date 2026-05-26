// 拍菜识谱 - Frontend App
// API 对象由 standalone.js 提供（独立模式）或由后端提供（服务器模式）
// 如果 API 未定义，使用空对象（兼容旧模式）
if (typeof API === 'undefined') {
  var API = {
    async recognize(formData) {
      const r = await fetch('/api/recognize', { method: 'POST', body: formData });
      if (!r.ok) { const e = await r.json(); throw new Error(e.error); }
      return r.json();
    },
    async saveDish(data) {
      const r = await fetch('/api/dishes', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data) });
      if (!r.ok) { const e = await r.json(); throw new Error(e.error); }
      return r.json();
    },
    async getDishes(params = '') {
      const r = await fetch('/api/dishes?' + params);
      return r.json();
    },
    async getDish(id) {
      const r = await fetch('/api/dishes/' + id);
      if (!r.ok) throw new Error('not found');
      return r.json();
    },
    async deleteDish(id) {
      await fetch('/api/dishes/' + id, { method: 'DELETE' });
    },
    async recommend(count, tag) {
      let url = '/api/recommend?count=' + count;
      if (tag) url += '&tag=' + encodeURIComponent(tag);
      const r = await fetch(url);
      return r.json();
    },
    async getTags() {
      const r = await fetch('/api/tags');
      return r.json();
    },
    async createShoppingList(data) {
      const r = await fetch('/api/shopping-lists', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data) });
      if (!r.ok) { const e = await r.json(); throw new Error(e.error); }
      return r.json();
    },
    async getShoppingLists() {
      const r = await fetch('/api/shopping-lists');
      return r.json();
    },
    async getShoppingList(id) {
      const r = await fetch('/api/shopping-lists/' + id);
      return r.json();
    },
    async updateShoppingList(id, data) {
      const r = await fetch('/api/shopping-lists/' + id, { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data) });
      return r.json();
    },
    async deleteShoppingList(id) {
      await fetch('/api/shopping-lists/' + id, { method: 'DELETE' });
    },
    async getStats() {
      const r = await fetch('/api/stats');
      return r.json();
    },
    async getSettings() {
      const s = await (await fetch('/api/settings')).json();
      return s;
    },
    async saveSettings(data) {
      await fetch('/api/settings', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data) });
      return { success: true };
    },
    async testConnection() {
      const r = await fetch('/api/test-connection', { method: 'POST' });
      return r.json();
    }
  };
}

// Toast
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2500);
}

// Loading
function showLoading(text) {
  const el = document.getElementById('loadingOverlay');
  document.getElementById('loadingText').textContent = text || '加载中...';
  el.style.display = 'flex';
}
function hideLoading() {
  document.getElementById('loadingOverlay').style.display = 'none';
}

// Router
let currentPage = 'home';
let pageState = {};
let pickerState = { mode: 'random', count: 3, tag: '', selected: new Set(), dishes: [] };
let recognitionResult = null;

function navigate(page, state) {
  currentPage = page;
  if (state !== undefined) pageState[page] = state;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const pageEl = document.getElementById('page-' + page);
  if (pageEl) pageEl.classList.add('active');
  document.querySelectorAll('.nav-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.page === page);
  });
  renderPage(page);
  window.scrollTo(0, 0);
}

// Render page
function renderPage(page) {
  const container = document.getElementById('pageContainer');
  switch(page) {
    case 'home': renderHome(container); break;
    case 'result': renderResult(container); break;
    case 'dishes': renderDishes(container); break;
    case 'dish-detail': renderDishDetail(container); break;
    case 'picker': renderPicker(container); break;
    case 'shopping': renderShopping(container); break;
    case 'shopping-detail': renderShoppingDetail(container); break;
    case 'settings': renderSettings(container); break;
  }
}

// ========== Home Page ==========
async function renderHome(container) {
  container.innerHTML = ''
    + '<div class="page active" id="page-home">'
    + '<div class="upload-zone" id="uploadZone">'
    + '<div class="upload-icon">📷</div>'
    + '<h3>拍照识别菜品</h3>'
    + '<p>支持 JPG / PNG，自动压缩上传</p>'
    + '<input type="file" id="fileInput" accept="image/jpeg,image/png" capture="environment">'
    + '</div>'
    + '<div class="section-title">最近识别 <span class="count" id="dishCount"></span></div>'
    + '<div class="dish-grid" id="recentDishes"></div>'
    + '</div>';

  document.getElementById('uploadZone').onclick = () => document.getElementById('fileInput').click();
  document.getElementById('fileInput').onchange = handleUpload;

  try {
    const dishes = await API.getDishes('limit=6');
    document.getElementById('dishCount').textContent = '共 ' + dishes.length + ' 道';
    const grid = document.getElementById('recentDishes');
    if (dishes.length === 0) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">🍳</div><h4>还没有菜品</h4><p>拍照上传第一道菜吧</p></div>';
    } else {
      grid.innerHTML = dishes.map(d => dishCardHTML(d)).join('');
      grid.querySelectorAll('.dish-card').forEach(card => {
        card.onclick = () => navigate('dish-detail', card.dataset.id);
      });
    }
  } catch(e) {
    console.error(e);
  }
}

function dishCardHTML(d) {
  const tags = (d.tags || []).slice(0, 3).map(t => '<span class="tag">' + esc(t) + '</span>').join('');
  return '<div class="dish-card" data-id="' + d.id + '">'
    + '<img class="card-img" src="' + (d.thumbnail_path || d.image_path || '') + '" alt="' + esc(d.name) + '" loading="lazy">'
    + '<div class="card-body"><div class="card-name">' + esc(d.name) + '</div><div class="card-tags">' + tags + '</div></div>'
    + '</div>';
}

function dishCardSelectableHTML(d, selected) {
  const tags = (d.tags || []).slice(0, 3).map(t => '<span class="tag">' + esc(t) + '</span>').join('');
  const sel = selected ? ' selected' : '';
  return '<div class="dish-card selectable-dish-card' + sel + '" data-id="' + d.id + '">'
    + '<div class="check-overlay">' + (selected ? '✓' : '') + '</div>'
    + '<img class="card-img" src="' + (d.thumbnail_path || d.image_path || '') + '" alt="' + esc(d.name) + '" loading="lazy">'
    + '<div class="card-body"><div class="card-name">' + esc(d.name) + '</div><div class="card-tags">' + tags + '</div></div>'
    + '</div>';
}

function esc(s) { return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

// Upload handler
async function handleUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  showLoading('识别中…');
  try {
    const fd = new FormData();
    fd.append('image', file);
    const result = await API.recognize(fd);
    recognitionResult = result;
    navigate('result');
  } catch(err) {
    toast(err.message);
  } finally {
    hideLoading();
    e.target.value = '';
  }
}

// ========== Result Page ==========
function renderResult(container) {
  const r = recognitionResult;
  if (!r) { navigate('home'); return; }
  const stars = '⭐'.repeat(r.difficulty || 3);
  const ingredients = (r.ingredients || []).map(i =>
    '<span class="ingredient-item">' + esc(i.name) + '<span class="amount">' + esc(i.amount || '') + '</span></span>'
  ).join('');
  const steps = (r.steps || []).map((s, idx) =>
    '<div class="step-item"><div class="step-num">' + (idx + 1) + '</div><div>' + esc(s.description || s) + '</div></div>'
  ).join('');
  const tips = (r.tips || []).map(t =>
    '<li class="tip-item">' + esc(t) + '</li>'
  ).join('');
  const tags = (r.tags || []).map(t => '<span class="tag">' + esc(t) + '</span>').join('');

  container.innerHTML = ''
    + '<div class="page active" id="page-result">'
    + '<div class="result-card">'
    + '<img class="result-image" src="' + r.imagePath + '" alt="' + esc(r.dishName) + '">'
    + '<div class="result-body">'
    + '<div class="result-dish-name">' + esc(r.dishName) + '<span class="difficulty-stars">' + stars + '</span></div>'
    + '<div class="tag-list">' + tags + '</div>'
    + '</div></div>'
    + (ingredients ? '<div class="result-card"><div class="result-body"><div class="result-section"><h4>🛒 所需食材</h4><div class="ingredient-list">' + ingredients + '</div></div></div></div>' : '')
    + (steps ? '<div class="result-card"><div class="result-body"><div class="result-section"><h4>👨‍🍳 做法步骤</h4><div class="step-list">' + steps + '</div></div></div></div>' : '')
    + (tips ? '<div class="result-card"><div class="result-body"><div class="result-section"><h4>💡 小贴士</h4><ul class="tip-list">' + tips + '</ul></div></div></div>' : '')
    + `<div class="btn-group"><button class="btn btn-outline" onclick="navigate('home')">返回</button><button class="btn btn-primary" id="btnSave">保存菜品</button></div>`
    + '</div>';

  document.getElementById('btnSave').onclick = async function() {
    showLoading('保存中…');
    try {
      await API.saveDish({
        imageId: r.imageId,
        dishName: r.dishName,
        ingredients: r.ingredients,
        steps: r.steps,
        tips: r.tips,
        tags: r.tags,
        difficulty: r.difficulty,
        isHealthy: r.isHealthy,
        healthReason: r.healthReason
      });
      // 保存后立即强制持久化
      await DB._persist();
      toast('✓ 菜品已保存');
      recognitionResult = null;
      navigate('home');
    } catch(err) {
      toast(err.message);
    } finally {
      hideLoading();
    }
  };
}

// ========== Dishes Page ==========
let dishesSelected = new Set();
let dishesSelectMode = false;
let allDishesData = [];

// 食材分类映射
const ingredientCategories = {
  '肉类': ['猪肉', '牛肉', '羊肉', '鸡肉', '鸭肉', '鹅肉', '肉', '排骨', '里脊', '五花肉', '牛腩', '牛腱', '鸡腿', '鸡翅', '鸡胸', '鸭腿', '培根', '火腿', '香肠', '腊肉', '肉丸', '肉馅'],
  '海鲜': ['鱼', '虾', '蟹', '贝', '鱿鱼', '墨鱼', '海参', '鲍鱼', '龙虾', '三文鱼', '鳕鱼', '带鱼', '黄鱼', '鲫鱼', '鲤鱼', '草鱼', '鲈鱼', '桂鱼', '生蚝', '扇贝', '蛤蜊', '花甲', '蛏子', '虾仁', '虾皮'],
  '蔬菜': ['白菜', '青菜', '菠菜', '芹菜', '韭菜', '葱', '姜', '蒜', '洋葱', '土豆', '马铃薯', '番茄', '西红柿', '黄瓜', '冬瓜', '南瓜', '丝瓜', '苦瓜', '茄子', '豆角', '四季豆', '豌豆', '毛豆', '豆芽', '豆腐', '豆皮', '豆干', '腐竹', '木耳', '香菇', '蘑菇', '金针菇', '杏鲍菇', '平菇', '口蘑', '胡萝卜', '白萝卜', '青萝卜', '红薯', '紫薯', '山药', '芋头', '莲藕', '茭白', '笋', '芦笋', '莴笋', '生菜', '油麦菜', '空心菜', '木耳菜', '苋菜', '芥菜', '荠菜', '茼蒿', '香菜', '茴香', '紫苏', '薄荷', '罗勒', '西葫芦', '秋葵', '荷兰豆', '菜花', '西兰花', '花菜', '卷心菜', '包菜', '紫甘蓝', '大白菜', '小白菜'],
  '水果': ['苹果', '香蕉', '梨', '桃', '李子', '杏', '樱桃', '葡萄', '西瓜', '哈密瓜', '香瓜', '草莓', '蓝莓', '覆盆子', '黑莓', '蔓越莓', '橙子', '橘子', '柚子', '柠檬', '金桔', '芒果', '菠萝', '凤梨', '榴莲', '山竹', '荔枝', '龙眼', '桂圆', '火龙果', '猕猴桃', '奇异果', '百香果', '石榴', '柿子', '枣', '山楂', '椰子', '甘蔗', '木瓜', '杨桃', '枇杷', '桑葚', '杨梅', '青梅'],
  '蛋奶': ['鸡蛋', '鸭蛋', '鹅蛋', '鹌鹑蛋', '皮蛋', '咸蛋', '牛奶', '酸奶', '奶酪', '芝士', '奶油', '黄油', '奶粉'],
  '主食': ['米', '大米', '糯米', '糙米', '黑米', '红米', '小米', '玉米', '面粉', '面条', '挂面', '拉面', '意面', '米粉', '米线', '河粉', '粉丝', '粉条', '红薯粉', '土豆粉', '年糕', '汤圆', '饺子皮', '馄饨皮', '春卷皮', '面包', '馒头', '包子', '饺子', '馄饨', '汤圆', '粽子', '烧饼', '油条', '煎饼', '饼干', '蛋糕', '披萨', '汉堡'],
  '调料': ['油', '盐', '糖', '酱油', '生抽', '老抽', '醋', '料酒', '黄酒', '白酒', '啤酒', '红酒', '蚝油', '香油', '芝麻油', '花椒油', '辣椒油', '豆瓣酱', '黄豆酱', '甜面酱', '番茄酱', '沙拉酱', '芝麻酱', '花生酱', '辣椒酱', '剁椒', '泡椒', '腐乳', '豆豉', '咸菜', '榨菜', '酸菜', '泡菜', '咖喱', '八角', '桂皮', '花椒', '胡椒', '黑胡椒', '白胡椒', '五香粉', '十三香', '孜然', '茴香', '香叶', '草果', '豆蔻', '砂仁', '丁香', '甘草', '陈皮', '枸杞', '红枣', '桂圆', '莲子', '百合', '银耳', '燕窝', '虫草花', '党参', '当归', '黄芪', '枸杞', '蜂蜜', '果酱', '巧克力', '可可粉', '抹茶粉', '奶粉', '酵母', '泡打粉', '小苏打', '淀粉', '生粉', '玉米淀粉', '土豆淀粉', '红薯淀粉', '面粉', '澄粉', '糯米粉', '粘米粉'],
  '坚果': ['花生', '瓜子', '核桃', '杏仁', '腰果', '开心果', '榛子', '松子', '栗子', '板栗', '莲子', '芝麻', '白芝麻', '黑芝麻'],
  '其他': []
};

// 获取食材分类
function getIngredientCategory(name) {
  if (!name) return '其他';
  const lowerName = name.toLowerCase();
  for (const [category, keywords] of Object.entries(ingredientCategories)) {
    if (category === '其他') continue;
    for (const keyword of keywords) {
      if (lowerName.includes(keyword)) return category;
    }
  }
  return '其他';
}

// 带复选框的菜品卡片
function dishCardWithCheckboxHTML(d, selected) {
  const tags = (d.tags || []).slice(0, 3).map(t => '<span class="tag">' + esc(t) + '</span>').join('');
  const selClass = selected ? ' selected' : '';
  return '<div class="dish-card' + selClass + '" data-id="' + d.id + '">'
    + '<div class="card-checkbox"></div>'
    + '<img class="card-img" src="' + (d.thumbnail_path || d.image_path || '') + '" alt="' + esc(d.name) + '" loading="lazy">'
    + '<div class="card-body"><div class="card-name">' + esc(d.name) + '</div><div class="card-tags">' + tags + '</div></div>'
    + '</div>';
}

// 显示食材汇总弹窗
function showIngredientModal(selectedDishes) {
  // 收集所有食材
  const ingredientMap = new Map();
  const categoryMap = new Map();

  selectedDishes.forEach(dish => {
    const ingredients = dish.ingredients || [];
    ingredients.forEach(ing => {
      const name = ing.name || ing;
      const amount = ing.amount || '';
      const category = getIngredientCategory(name);
      
      if (!ingredientMap.has(name)) {
        ingredientMap.set(name, { name, amount, from: [], category });
      }
      const item = ingredientMap.get(name);
      if (!item.from.includes(dish.name)) {
        item.from.push(dish.name);
      }
    });
  });

  // 按分类分组
  ingredientMap.forEach(item => {
    if (!categoryMap.has(item.category)) {
      categoryMap.set(item.category, []);
    }
    categoryMap.get(item.category).push(item);
  });

  // 分类排序
  const categoryOrder = ['肉类', '海鲜', '蔬菜', '水果', '蛋奶', '主食', '调料', '坚果', '其他'];
  const sortedCategories = categoryOrder.filter(c => categoryMap.has(c));

  // 生成HTML
  let categoriesHTML = '';
  if (sortedCategories.length === 0) {
    categoriesHTML = '<div class="empty-ingredients"><div class="empty-icon">🛒</div><h4>暂无食材信息</h4><p>所选菜品没有记录食材</p></div>';
  } else {
    sortedCategories.forEach(category => {
      const items = categoryMap.get(category);
      const itemsHTML = items.map(item => {
        const fromHTML = item.from.length > 0 ? '<span class="from">' + item.from.length + '道菜</span>' : '';
        const amountHTML = item.amount ? '<span class="amount">' + esc(item.amount) + '</span>' : '';
        return '<div class="ingredient-category-item">'
          + esc(item.name) + amountHTML + fromHTML
          + '</div>';
      }).join('');
      
      const categoryIcons = {
        '肉类': '🥩', '海鲜': '🦐', '蔬菜': '🥬', '水果': '🍎',
        '蛋奶': '🥚', '主食': '🍚', '调料': '🧂', '坚果': '🥜', '其他': '📦'
      };
      
      categoriesHTML += '<div class="ingredient-category">'
        + '<div class="ingredient-category-title">' + (categoryIcons[category] || '📦') + ' ' + category + ' <span style="color:var(--text-muted);font-weight:400">(' + items.length + ')</span></div>'
        + '<div class="ingredient-category-items">' + itemsHTML + '</div>'
        + '</div>';
    });
  }

  const modalHTML = '<div class="ingredient-modal" id="ingredientModal">'
    + '<div class="ingredient-modal-content">'
    + '<div class="ingredient-modal-header">'
    + '<h3>🛒 食材汇总 (' + selectedDishes.length + '道菜)</h3>'
    + '<button class="ingredient-modal-close" onclick="closeIngredientModal()">×</button>'
    + '</div>'
    + '<div class="ingredient-modal-body">'
    + '<div class="ingredient-summary">'
    + '<div class="ingredient-summary-title">共需采购</div>'
    + '<div class="ingredient-summary-count">' + ingredientMap.size + ' 种食材</div>'
    + '</div>'
    + categoriesHTML
    + '</div></div></div>';

  document.body.insertAdjacentHTML('beforeend', modalHTML);
  
  // 点击背景关闭
  document.getElementById('ingredientModal').addEventListener('click', function(e) {
    if (e.target === this) closeIngredientModal();
  });
}

// 关闭食材汇总弹窗
function closeIngredientModal() {
  const modal = document.getElementById('ingredientModal');
  if (modal) modal.remove();
}

async function renderDishes(container) {
  dishesSelected.clear();
  dishesSelectMode = false;
  allDishesData = [];

  container.innerHTML = ''
    + '<div class="page active" id="page-dishes">'
    + '<div class="big-select-btn-container">'
    + '<button class="big-select-btn" id="btnEnterSelectMode">'
    + '<span class="big-select-btn-icon">🛒</span>'
    + '<span class="big-select-btn-text">点选菜品准备食材</span>'
    + '</button>'
    + '</div>'
    + '<div class="list-controls">'
    + '<input class="search-input" id="dishSearch" placeholder="🔍 搜索菜品…">'
    + '</div>'
    + '<div class="select-actions" id="selectActions" style="display:none">'
    + '<button class="select-btn" id="btnSelectAll">全选</button>'
    + '<button class="select-btn" id="btnCancelSelect">取消</button>'
    + '<span class="select-count">已选 <span id="selectCount">0</span> 道</span>'
    + '</div>'
    + '<div class="dish-grid" id="allDishes"></div>'
    + '<div class="selection-bar" id="ingredientBar" style="display:none">'
    + '<div class="selected-count">已选 <span id="barSelectCount">0</span> 道</div>'
    + '<button class="btn btn-primary btn-sm" id="btnShowIngredients">🛒 查看食材</button>'
    + '</div>'
    + '</div>';

  const grid = document.getElementById('allDishes');
  const search = document.getElementById('dishSearch');
  const selectActions = document.getElementById('selectActions');
  const ingredientBar = document.getElementById('ingredientBar');

  function updateSelectUI() {
    document.getElementById('selectCount').textContent = dishesSelected.size;
    document.getElementById('barSelectCount').textContent = dishesSelected.size;
    
    // 更新卡片选中状态
    grid.querySelectorAll('.dish-card').forEach(card => {
      const id = card.dataset.id;
      card.classList.toggle('selected', dishesSelected.has(id));
    });

    // 显示/隐藏底部栏
    ingredientBar.style.display = dishesSelected.size > 0 ? 'flex' : 'none';
  }

  function renderGrid() {
    if (allDishesData.length === 0) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">🍽️</div><h4>暂无菜品</h4><p>回到首页拍照识别吧</p></div>';
      return;
    }

    if (dishesSelectMode) {
      grid.classList.add('dish-select-mode');
      grid.innerHTML = allDishesData.map(d => dishCardWithCheckboxHTML(d, dishesSelected.has(d.id))).join('');
      
      // 绑定选择事件
      grid.querySelectorAll('.dish-card').forEach(card => {
        card.onclick = (e) => {
          // 如果点击的是复选框区域或卡片本身
          const id = card.dataset.id;
          if (dishesSelected.has(id)) {
            dishesSelected.delete(id);
          } else {
            dishesSelected.add(id);
          }
          updateSelectUI();
        };
      });
    } else {
      grid.classList.remove('dish-select-mode');
      grid.innerHTML = allDishesData.map(d => dishCardHTML(d)).join('');
      grid.querySelectorAll('.dish-card').forEach(card => {
        card.onclick = () => navigate('dish-detail', card.dataset.id);
      });
    }
  }

  async function load() {
    const params = new URLSearchParams();
    if (search.value) params.set('search', search.value);
    allDishesData = await API.getDishes(params.toString());
    renderGrid();
  }

  // 长按进入选择模式
  let longPressTimer;
  grid.addEventListener('mousedown', function(e) {
    const card = e.target.closest('.dish-card');
    if (!card || dishesSelectMode) return;
    longPressTimer = setTimeout(() => {
      dishesSelectMode = true;
      const id = card.dataset.id;
      dishesSelected.add(id);
      selectActions.style.display = 'flex';
      renderGrid();
      updateSelectUI();
      toast('已进入多选模式，点击菜品进行选择');
    }, 500);
  });
  
  grid.addEventListener('mouseup', () => clearTimeout(longPressTimer));
  grid.addEventListener('mouseleave', () => clearTimeout(longPressTimer));

  // 触摸设备长按支持
  grid.addEventListener('touchstart', function(e) {
    const card = e.target.closest('.dish-card');
    if (!card || dishesSelectMode) return;
    longPressTimer = setTimeout(() => {
      dishesSelectMode = true;
      const id = card.dataset.id;
      dishesSelected.add(id);
      selectActions.style.display = 'flex';
      renderGrid();
      updateSelectUI();
      toast('已进入多选模式，点击菜品进行选择');
    }, 500);
  });
  
  grid.addEventListener('touchend', () => clearTimeout(longPressTimer));

  // 全选按钮
  document.getElementById('btnSelectAll').onclick = () => {
    allDishesData.forEach(d => dishesSelected.add(d.id));
    updateSelectUI();
  };

  // 取消选择按钮
  document.getElementById('btnCancelSelect').onclick = () => {
    dishesSelectMode = false;
    dishesSelected.clear();
    selectActions.style.display = 'none';
    ingredientBar.style.display = 'none';
    renderGrid();
  };

  // 查看食材按钮
  document.getElementById('btnShowIngredients').onclick = () => {
    const selectedDishes = allDishesData.filter(d => dishesSelected.has(d.id));
    showIngredientModal(selectedDishes);
  };

  // 进入多选模式按钮
  document.getElementById('btnEnterSelectMode').onclick = () => {
    dishesSelectMode = true;
    selectActions.style.display = 'flex';
    renderGrid();
    toast('点击菜品进行选择，选好后点击下方"查看食材"');
  };

  search.oninput = debounce(load, 300);
  await load();
}

// ========== Dish Detail Page ==========
async function renderDishDetail(container) {
  const id = pageState['dish-detail'];
  if (!id) { navigate('dishes'); return; }
  showLoading();
  try {
    const d = await API.getDish(id);
    const stars = '⭐'.repeat(d.difficulty || 3);
    const ingredients = (d.ingredients || []).map(i =>
      '<span class="ingredient-item">' + esc(i.name) + '<span class="amount">' + esc(i.amount || '') + '</span></span>'
    ).join('');
    const stepsData = d.steps || {};
    const steps = (stepsData.steps || []).map((s, idx) =>
      '<div class="step-item"><div class="step-num">' + (idx + 1) + '</div><div>' + esc(s.description || s) + '</div></div>'
    ).join('');
    const tips = (stepsData.tips || []).map(t => '<li class="tip-item">' + esc(t) + '</li>').join('');
    const tags = (d.tags || []).map(t => '<span class="tag">' + esc(t) + '</span>').join('');
    
    // 健康标签
    const healthBadge = d.is_healthy 
      ? '<span class="health-badge healthy" title="' + esc(d.health_reason || '') + '">🥗 健康饮食</span>'
      : '<span class="health-badge normal">🍔 普通饮食</span>';

    container.innerHTML = ''
      + '<div class="page active" id="page-dish-detail">'
      + `<button class="back-btn" onclick="navigate('dishes')">← 返回列表</button>`
      + '<div class="result-card">'
      + '<img class="result-image" src="' + (d.image_path || '') + '" alt="' + esc(d.name) + '">'
      + '<div class="result-body">'
      + '<div class="result-dish-name">' + esc(d.name) + '<span class="difficulty-stars">' + stars + '</span></div>'
      + '<div class="tag-list">' + tags + '</div>'
      + '<div class="health-badge-wrapper">' + healthBadge + '</div>'
      + '</div></div>'
      + (ingredients ? '<div class="result-card"><div class="result-body"><div class="result-section"><h4>🛒 所需食材</h4><div class="ingredient-list">' + ingredients + '</div></div></div></div>' : '')
      + (steps ? '<div class="result-card"><div class="result-body"><div class="result-section"><h4>👨‍🍳 做法步骤</h4><div class="step-list">' + steps + '</div></div></div></div>' : '')
      + (tips ? '<div class="result-card"><div class="result-body"><div class="result-section"><h4>💡 小贴士</h4><ul class="tip-list">' + tips + '</ul></div></div></div>' : '')
      + `<div class="detail-actions"><button class="btn btn-outline btn-block" onclick="navigate('dishes')">返回</button><button class="btn btn-danger btn-block" id="btnDelete">删除菜品</button></div>`
      + '</div>';

    document.getElementById('btnDelete').onclick = async () => {
      if (!confirm('确定删除"' + d.name + '"？')) return;
      await API.deleteDish(d.id);
      toast('已删除');
      navigate('dishes');
    };

  } catch(err) {
    toast('加载失败');
    navigate('dishes');
  } finally {
    hideLoading();
  }
}

// ========== Picker Page ==========
async function renderPicker(container) {
  container.innerHTML = ''
    + '<div class="page active" id="page-picker">'
    + '<div class="picker-mode">'
    + '<button class="mode-btn active" id="modeRandom">🎲 随机推荐</button>'
    + '<button class="mode-btn" id="modeFilter">🔍 条件筛选</button>'
    + '</div>'
    + '<div id="pickerContent"></div>'
    + '</div>';

  const pickerContent = document.getElementById('pickerContent');
  const modeRandom = document.getElementById('modeRandom');
  const modeFilter = document.getElementById('modeFilter');

  function setMode(mode) {
    pickerState.mode = mode;
    modeRandom.classList.toggle('active', mode === 'random');
    modeFilter.classList.toggle('active', mode === 'filter');
    renderPickerContent(pickerContent);
  }

  modeRandom.onclick = () => setMode('random');
  modeFilter.onclick = () => setMode('filter');

  // Load all dishes once
  pickerState.dishes = await API.getDishes();
  await renderPickerContent(pickerContent);
}

async function renderPickerContent(el) {
  const dishes = pickerState.dishes;
  if (dishes.length === 0) {
    el.innerHTML = '<div class="empty-state"><div class="empty-icon">🍳</div><h4>还没有菜品</h4><p>先回首页拍照识别吧</p></div>';
    return;
  }

  if (pickerState.mode === 'random') {
    const tags = new Set();
    dishes.forEach(d => (d.tags || []).forEach(t => tags.add(t)));
    const tagChips = ['<button class="filter-chip' + (!pickerState.tag ? ' active' : '') + '" data-tag="">全部</button>']
      .concat([...tags].sort().map(t => '<button class="filter-chip' + (pickerState.tag === t ? ' active' : '') + '" data-tag="' + esc(t) + '">' + esc(t) + '</button>')).join('');

    el.innerHTML = ''
      + '<div class="filter-bar">' + tagChips + '</div>'
      + '<div class="recommend-controls">'
      + '<label>推荐</label>'
      + '<input type="range" id="recCount" min="1" max="8" value="' + pickerState.count + '">'
      + '<span class="count-display">' + pickerState.count + '</span>'
      + '<label>道</label>'
      + '</div>'
      + '<button class="btn btn-primary" id="btnRecommend">🎲 随机推荐</button>'
      + '<div class="dish-grid" id="recResults" style="margin-top:16px"></div>';

    document.getElementById('recCount').oninput = function() {
      pickerState.count = parseInt(this.value);
      document.querySelector('.count-display').textContent = this.value;
    };
    el.querySelectorAll('.filter-chip').forEach(chip => {
      chip.onclick = function() {
        pickerState.tag = this.dataset.tag;
        el.querySelectorAll('.filter-chip').forEach(c => c.classList.toggle('active', c.dataset.tag === pickerState.tag));
      };
    });
    document.getElementById('btnRecommend').onclick = async () => {
      showLoading('推荐中…');
      try {
        const results = await API.recommend(pickerState.count, pickerState.tag);
        const grid = document.getElementById('recResults');
        if (results.length === 0) {
          grid.innerHTML = '<p style="text-align:center;grid-column:1/-1;color:var(--text-muted)">没有符合条件的菜品</p>';
        } else {
          grid.innerHTML = results.map(d => dishCardHTML(d)).join('');
          grid.querySelectorAll('.dish-card').forEach(card => {
            card.onclick = () => navigate('dish-detail', card.dataset.id);
          });
        }
      } catch(err) { toast(err.message); }
      finally { hideLoading(); }
    };

  } else {
    // Filter mode
    const tags = new Set();
    dishes.forEach(d => (d.tags || []).forEach(t => tags.add(t)));
    const tagChips = ['<button class="filter-chip' + (!pickerState.tag ? ' active' : '') + '" data-tag="">全部</button>']
      .concat([...tags].sort().map(t => '<button class="filter-chip' + (pickerState.tag === t ? ' active' : '') + '" data-tag="' + esc(t) + '">' + esc(t) + '</button>')).join('');

    const filtered = pickerState.tag ? dishes.filter(d => (d.tags || []).includes(pickerState.tag)) : dishes;

    el.innerHTML = ''
      + '<div class="filter-bar">' + tagChips + '</div>'
      + '<div class="dish-grid" id="filteredDishes">'
      + filtered.map(d => dishCardSelectableHTML(d, pickerState.selected.has(d.id))).join('')
      + '</div>'
      + (pickerState.selected.size > 0 ? '<div class="selection-bar"><div class="selected-count">已选 <span>' + pickerState.selected.size + '</span> 道</div><button class="btn btn-primary btn-sm" id="btnGenerate">🛒 生成购物清单</button></div>' : '');

    el.querySelectorAll('.filter-chip').forEach(chip => {
      chip.onclick = () => {
        pickerState.tag = chip.dataset.tag;
        pickerState.selected.clear();
        renderPickerContent(el);
      };
    });
    el.querySelectorAll('.selectable-dish-card').forEach(card => {
      card.onclick = () => {
        const id = card.dataset.id;
        if (pickerState.selected.has(id)) {
          pickerState.selected.delete(id);
        } else {
          pickerState.selected.add(id);
        }
        renderPickerContent(el);
      };
    });

    const btnGen = document.getElementById('btnGenerate');
    if (btnGen) {
      btnGen.onclick = async () => {
        showLoading('生成中…');
        try {
          const dishNames = [...pickerState.selected].map(id => {
            const d = dishes.find(dd => dd.id === id);
            return d ? d.name : '';
          }).filter(Boolean);
          const list = await API.createShoppingList({
            name: dishNames.join('、') + ' 的购物清单',
            dishIds: [...pickerState.selected]
          });
          pickerState.selected.clear();
          toast('✓ 购物清单已生成');
          navigate('shopping-detail', list.id);
        } catch(err) { toast(err.message); }
        finally { hideLoading(); }
      };
    }
  }
}

// ========== Shopping Page ==========
async function renderShopping(container) {
  container.innerHTML = ''
    + '<div class="page active" id="page-shopping">'
    + '<div class="section-title">🛒 购物清单</div>'
    + '<div id="shoppingLists"></div>'
    + '</div>';

  const el = document.getElementById('shoppingLists');
  try {
    const lists = await API.getShoppingLists();
    if (lists.length === 0) {
      el.innerHTML = '<div class="empty-state"><div class="empty-icon">🛒</div><h4>暂无清单</h4><p>在"吃什么"页面选择菜品生成</p></div>';
    } else {
      el.innerHTML = lists.map(l => {
        const items = l.items || [];
        const checked = items.filter(i => i.checked).length;
        const preview = items.slice(0, 3).map(i => i.name).join('、') + (items.length > 3 ? ' 等' + items.length + '种' : '');
        const date = new Date(l.created_at).toLocaleDateString('zh-CN');
        return '<div class="shopping-list-card" data-id="' + l.id + '">'
          + '<div class="list-header"><span class="list-name">' + esc(l.name) + '</span><span class="list-date">' + date + '</span></div>'
          + '<div class="list-preview">' + esc(preview) + ' (' + checked + '/' + items.length + ' 已买)</div>'
          + '</div>';
      }).join('');
      el.querySelectorAll('.shopping-list-card').forEach(card => {
        card.onclick = () => navigate('shopping-detail', card.dataset.id);
      });
    }
  } catch(err) { console.error(err); }
}

// ========== Shopping Detail Page ==========
async function renderShoppingDetail(container) {
  const id = pageState['shopping-detail'];
  if (!id) { navigate('shopping'); return; }
  showLoading();
  try {
    const list = await API.getShoppingList(id);
    const items = list.items || [];
    const checked = items.filter(i => i.checked).length;

    container.innerHTML = ''
      + '<div class="page active" id="page-shopping-detail">'
      + `<button class="back-btn" onclick="navigate('shopping')">← 返回清单</button>`
      + '<div class="list-header-row"><h3 style="font-size:1.1rem">' + esc(list.name) + '</h3><span class="list-completed">' + checked + '/' + items.length + ' 已买</span></div>'
      + '<div class="result-card"><div class="result-body" id="shopItems">'
      + items.map((item, idx) => '<div class="shopping-item' + (item.checked ? ' checked' : '') + '">'
        + '<input type="checkbox" ' + (item.checked ? 'checked' : '') + ' data-idx="' + idx + '">'
        + '<div class="item-info"><div class="item-name">' + esc(item.name) + '</div>'
        + '<div class="item-amount">' + esc(item.amount || '') + '</div>'
        + (item.fromDishes && item.fromDishes.length ? '<div class="item-from">🍳 ' + esc(item.fromDishes.join('、')) + '</div>' : '')
        + '</div></div>').join('')
      + '</div></div>'
      + '<div class="btn-group" style="margin-top:12px">'
      + '<button class="btn btn-outline btn-block" id="btnClearChecks">取消全部勾选</button>'
      + '<button class="btn btn-danger btn-block" id="btnDeleteList">🗑 删除清单</button>'
      + '</div>'
      + '</div>';

    // Checkbox handler
    document.querySelectorAll('#shopItems input[type=checkbox]').forEach(cb => {
      cb.onchange = async function() {
        const idx = parseInt(this.dataset.idx);
        items[idx].checked = this.checked;
        await API.updateShoppingList(id, { items });
        // Update counter
        const c = items.filter(i => i.checked).length;
        document.querySelector('.list-completed').textContent = c + '/' + items.length + ' 已买';
        const itemDiv = this.closest('.shopping-item');
        itemDiv.classList.toggle('checked', this.checked);
      };
    });

    document.getElementById('btnClearChecks').onclick = async () => {
      items.forEach(i => i.checked = false);
      await API.updateShoppingList(id, { items });
      renderShoppingDetail(container);
    };

    document.getElementById('btnDeleteList').onclick = async () => {
      if (!confirm('确定删除这个清单？')) return;
      await API.deleteShoppingList(id);
      toast('已删除');
      navigate('shopping');
    };

  } catch(err) {
    toast('加载失败');
    navigate('shopping');
  } finally {
    hideLoading();
  }
}

// ========== Utils ==========
function debounce(fn, ms) {
  let t;
  return function(...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), ms);
  };
}


// ========== Settings Page ==========
async function renderSettings(container) {
  container.innerHTML = ''
    + '<div class="page active" id="page-settings">'
    + '<div class="settings-card">'
    + '<h3>⚙️ API 配置</h3>'
    + '<div id="apiStatus"></div>'
    + '<div class="form-group"><label>API Key</label><input class="form-input" id="inputApiKey" type="password" placeholder="sk-..."></div>'
    + '<div class="form-group"><label>API 地址 (Base URL)</label><input class="form-input" id="inputBaseUrl" placeholder="https://api.openai.com/v1"><div class="form-hint">支持 OpenAI、通义千问、深求等兼容接口</div></div>'
    + '<div class="form-group"><label>模型 (Model)</label><input class="form-input" id="inputModel" placeholder="gpt-4o"><div class="form-hint">如 gpt-4o、qwen-vl-max、claude-3-opus 等</div></div>'
    + '<div style="margin-bottom:16px"><button class="btn btn-outline btn-block" id="btnDefaultModel" type="button">🚀 使用默认大模型（通义千问）</button><div class="form-hint">一键填入通义千问配置，无需手动填写</div></div>'
    + '<div class="form-actions"><button class="btn btn-outline" id="btnTest" style="flex:1">🔍 测试连接</button><button class="btn btn-primary" id="btnSave" style="flex:1">💾 保存配置</button></div>'
    + '<div id="testResult"></div>'
    + '</div>'
    + '<div class="settings-card">'
    + '<h3>📖 使用说明</h3>'
    + '<p style="font-size:.82rem;color:var(--text-secondary);line-height:1.8">'
    + '① 填写 API Key 和模型名称<br>'
    + '② 点击"测试连接"确认配置有效<br>'
    + '③ 点击"保存配置"即可使用<br>'
    + '④ 所有数据保存在本地，无需服务器'
    + '</p>'
    + '</div>'
    + '</div>';

  // Load current settings
  try {
    const s = await API.getSettings();
    document.getElementById('inputApiKey').value = s.apiKey;
    document.getElementById('inputBaseUrl').value = s.baseUrl;
    document.getElementById('inputModel').value = s.model;
    const status = document.getElementById('apiStatus');
    status.innerHTML = s.hasKey
      ? '<span class="status-badge ok">✅ 已配置</span>'
      : '<span class="status-badge warn">⚠️ 未配置，请填写 API Key</span>';
  } catch(e) { console.error(e); }

  // Use default model
  document.getElementById('btnDefaultModel').onclick = () => {
    document.getElementById('inputApiKey').value = 'sk-f60c086f7e414253b791dfdcccf8fa4e';
    document.getElementById('inputBaseUrl').value = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
    document.getElementById('inputModel').value = 'qwen3-omni-flash';
    toast('✅ 已填入默认模型配置，点击"保存配置"即可使用');
  };

  // Test connection
  document.getElementById('btnTest').onclick = async () => {
    const resultEl = document.getElementById('testResult');
    resultEl.innerHTML = '<div class="test-result" style="background:#eff6ff;color:var(--blue)">测试中…</div>';
    try {
      // 先临时保存配置
      await API.saveSettings({
        apiKey: document.getElementById('inputApiKey').value,
        baseUrl: document.getElementById('inputBaseUrl').value.trim(),
        model: document.getElementById('inputModel').value.trim()
      });
      // 然后测试连接
      const data = await API.testConnection();
      if (data.success) {
        resultEl.innerHTML = '<div class="test-result success">✅ 连接成功！' + (data.model ? ' 模型：' + esc(data.model) : '') + '</div>';
      } else {
        resultEl.innerHTML = '<div class="test-result fail">❌ ' + esc(data.error || '连接失败') + '</div>';
      }
    } catch(e) {
      resultEl.innerHTML = '<div class="test-result fail">❌ ' + esc(e.message) + '</div>';
    }
  };

  // Save
  document.getElementById('btnSave').onclick = async () => {
    const apiKey = document.getElementById('inputApiKey').value.trim();
    if (!apiKey) { toast('请填写 API Key'); return; }
    try {
      await API.saveSettings({
        apiKey: apiKey,
        baseUrl: document.getElementById('inputBaseUrl').value.trim(),
        model: document.getElementById('inputModel').value.trim()
      });
      toast('✅ 配置已保存');
      // Update status
      const status = document.getElementById('apiStatus');
      status.innerHTML = '<span class="status-badge ok">✅ 已配置</span>';
      // Mask the key
      const k = apiKey;
      document.getElementById('inputApiKey').value = k.length > 8 ? k.slice(0, 4) + '****' + k.slice(-4) : k;
    } catch(e) { toast(e.message); }
  };
}

// ========== Init ==========
document.getElementById('navTabs').addEventListener('click', function(e) {
  const tab = e.target.closest('.nav-tab');
  if (!tab) return;
  const page = tab.dataset.page;
  pickerState.selected.clear();
  navigate(page);
});

// Start
navigate('home');
