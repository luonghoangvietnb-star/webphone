const brands = [
  { id: 'samsung', name: '<img src="IMG/samsung.png" alt="Samsung" style="width:70px;height:20px;object-fit:contain;">', icon: '' },
  { id: 'iphone', name: '<img src="IMG/apple.png" alt="iphone" style="width:70px;height:20px;object-fit:contain;">', icon: '' },
  { id: 'xiaomi', name: '<img src="IMG/xiaomi.png" alt="xiaomi" style="width:70px;height:20px;object-fit:contain;">', icon: '' },
  { id: 'oppo', name: '<img src="IMG/oppo.png" alt="oppo" style="width:70px;height:20px;object-fit:contain;">', icon: '' },
  { id: 'vivo', name: '<img src="IMG/vivo.png" alt="vivo" style="width:70px;height:20px;object-fit:contain;">', icon: '' },
  { id: 'realme', name: '<img src="IMG/realme.png" alt="realme" style="width:70px;height:20px;object-fit:contain;">', icon: '' }
];

const tabs = [
  { id: 'featured', label: '✨ Nổi bật' },
  { id: 'bestseller', label: '📈 Bán chạy' },
  { id: 'installment', label: '💳 Trả góp 0%' },
  { id: 'deals', label: '⚡ Giá tốt' },
  { id: 'samsung', label: 'Samsung' },
  { id: 'iphone', label: 'iPhone' },
  { id: 'xiaomi', label: 'Xiaomi' },
  { id: 'oppo', label: 'OPPO' },
  { id: 'vivo', label: 'Vivo' },
  { id: 'realme', label: 'Realme' }
];

// ==================== STATE ====================
let state = {
  activeTab: 'featured',
  searchQuery: '',
  cart: JSON.parse(localStorage.getItem('cart') || '{}'),
  comparingProducts: JSON.parse(localStorage.getItem('comparingProducts') || '[]')
};

function saveShopState() {
  localStorage.setItem('cart', JSON.stringify(state.cart));
  localStorage.setItem('comparingProducts', JSON.stringify(state.comparingProducts));
}

// ==================== UTILITY FUNCTIONS ====================
function formatPrice(price) {
  return price.toLocaleString('vi-VN') + '₫';
}

function showToast(message, type = 'success') {
  const toastContainer = document.getElementById('toastContainer');
  if (!toastContainer) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;

  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('hide');
  }, 2500);

  setTimeout(() => {
    toast.remove();
  }, 3000);
}

function filterProducts() {
  let filtered = [...products];

  // Filter by tab
  if (state.activeTab === 'bestseller') {
    filtered.sort((a, b) => b.reviews - a.reviews);
  } else if (state.activeTab === 'deals') {
    filtered = filtered.filter(p => p.msrp > p.price);
  } else if (state.activeTab === 'installment') {
    filtered = filtered.filter(p => p.price > 5000000);
  } else if (['samsung', 'iphone', 'xiaomi', 'oppo', 'vivo', 'realme'].includes(state.activeTab)) {
    const brandMap = {
      'iphone': 'Apple',
      'samsung': 'Samsung',
      'xiaomi': 'Xiaomi',
      'oppo': 'OPPO',
      'vivo': 'Vivo',
      'realme': 'Realme'
    };
    
    filtered = filtered.filter(p => p.brand === brandMap[state.activeTab]);
  }

  // Filter by search
  if (state.searchQuery) {
    filtered = filtered.filter(p =>
      p.name.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
      p.brand.toLowerCase().includes(state.searchQuery.toLowerCase())
    );
  }

  return filtered;
}

// ==================== RENDER FUNCTIONS ====================
function renderBrands() {
  const brandList = document.getElementById('brandList');
  if (!brandList) return;

  brandList.innerHTML = brands.map(brand => `
    <button class="brand-btn" onclick="handleBrandClick('${brand.id}')">
      ${brand.icon} ${brand.name}
    </button>
  `).join('');
}

function renderTabs() {
  const tabsContainer = document.getElementById('filterTabs');
  if (!tabsContainer) return;

  tabsContainer.innerHTML = tabs.map(tab => `
    <button class="tab-btn ${state.activeTab === tab.id ? 'active' : ''}" onclick="handleTabChange('${tab.id}')">
      ${tab.label}
    </button>
  `).join('');
}



function generateStars(rating) {
  let stars = '';
  for (let i = 0; i < 5; i++) {
    if (i < rating) {
      stars += '<span class="star filled">⭐</span>';
    } else {
      stars += '<span class="star empty">☆</span>';
    }
  }
  return stars;
}

function getCartTotalQuantity() {
  return Object.values(state.cart).reduce((sum, quantity) => sum + quantity, 0);
}

function updateCartCount() {
  const cartCountElement = document.getElementById('cartCount');
  const cartMiniCount = document.getElementById('cartMiniCount');

  const totalQuantity = getCartTotalQuantity();

  if (cartCountElement) {
    cartCountElement.textContent = totalQuantity;
  }

  if (cartMiniCount) {
    cartMiniCount.textContent = totalQuantity;
  }
}

function renderCartMiniPanel() {
  const cartMiniList = document.getElementById('cartMiniList');
  const cartMiniPanel = document.getElementById('cartMiniPanel');

  if (!cartMiniList || !cartMiniPanel) return;

  const cartItems = Object.entries(state.cart)
    .map(([id, quantity]) => {
      const product = products.find(p => p.id === id);
      return product ? { ...product, quantity } : null;
    })
    .filter(Boolean);

  if (cartItems.length === 0) {
    cartMiniPanel.classList.remove('active');
    cartMiniList.innerHTML = `<p class="mini-empty">Giỏ hàng đang trống.</p>`;
    return;
  }

  cartMiniPanel.classList.add('active');

  const totalQuantity = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  const totalPrice = cartItems.reduce((sum, item) => {
    return sum + item.price * item.quantity;
  }, 0);

  const totalDiscount = cartItems.reduce((sum, item) => {
    const discount = item.msrp > item.price ? item.msrp - item.price : 0;
    return sum + discount * item.quantity;
  }, 0);

  cartMiniList.innerHTML = `
    <div class="mini-product-scroll">
      ${cartItems.map(item => {
    const discount = item.msrp > item.price ? item.msrp - item.price : 0;

    return `
          <div class="mini-product-item cart-mini-item">
            <div class="cart-left-column">
              <img src="${item.image}" alt="${item.name}">
              <div class="cart-quantity-badge">x${item.quantity}</div>
            </div>

            <div class="mini-product-info cart-product-info">
              <h4>${item.name}</h4>

              <div class="mini-price-row">
                <p>${formatPrice(item.price)}</p>
                ${discount > 0 ? `<span class="mini-old-price">${formatPrice(item.msrp)}</span>` : ''}
              </div>

              ${discount > 0 ? `
                <small class="mini-discount">Giảm ${formatPrice(discount)}</small>
              ` : ''}
            </div>

            <button class="mini-remove-btn" onclick="removeCartItem('${item.id}')">×</button>
          </div>
        `;
  }).join('')}
    </div>

    <div class="mini-summary">
      <div>
        <span>Tổng tiền</span>
        <strong>${formatPrice(totalPrice)}</strong>
      </div>

      ${totalDiscount > 0 ? `
        <div class="mini-saving">
          <span>Tiết kiệm</span>
          <strong>${formatPrice(totalDiscount)}</strong>
        </div>
      ` : ''}
    </div>

    <button class="mini-action-btn" onclick="showCart()">
      Xem giỏ hàng
    </button>
  `;
  
}



function renderCompareMiniCart() {
  const miniList = document.getElementById('compareMiniList');
  const miniCount = document.getElementById('compareMiniCount');
  const compareMiniCart = document.getElementById('compareMiniCart');

  if (!miniList || !miniCount || !compareMiniCart) return;

  const selectedProducts = state.comparingProducts
    .map(id => products.find(product => product.id === id))
    .filter(Boolean);

  miniCount.textContent = selectedProducts.length;

  if (selectedProducts.length === 0) {
    compareMiniCart.classList.remove('active');
    miniList.innerHTML = `<p class="mini-empty">Chưa chọn sản phẩm.</p>`;
    return;
  }

  compareMiniCart.classList.add('active');

  miniList.innerHTML = `
    <div class="mini-product-scroll">
      ${selectedProducts.map(product => `
        <div class="mini-product-item">
          <img src="${product.image}" alt="${product.name}">

          <div class="mini-product-info">
            <h4>${product.name}</h4>
            <p>${formatPrice(product.price)}</p>
          </div>

          <button class="mini-remove-btn" onclick="handleCompareToggle('${product.id}')">×</button>
        </div>
      `).join('')}
    </div>

    ${selectedProducts.length >= 2 ? `
      <button class="mini-action-btn compare-action" onclick="openCompareModal()">
        So sánh ${selectedProducts.length} sản phẩm
      </button>
    ` : `
      <p class="mini-note">Chọn thêm 1 sản phẩm nữa để so sánh.</p>
    `}
  `;
}

function closeCompareModal() {
  document.getElementById('compareModal').classList.remove('active');
  document.body.classList.remove('modal-open');
}

function renderCompareModal() {
  const compareModalContent = document.getElementById('compareModalContent');
  if (!compareModalContent) return;

  const selectedProducts = state.comparingProducts
    .map(id => products.find(product => product.id === id))
    .filter(Boolean);

  compareModalContent.innerHTML = `
    <section class="compare-product-header compare-count-${selectedProducts.length}">
      ${selectedProducts.map(product => `
        <div class="compare-product-main">
          <img src="${product.image}" alt="${product.name}">
          <h3>${product.name}</h3>
          <p>${product.brand}</p>
          <strong>${formatPrice(product.price)}</strong>
        </div>
      `).join('')}
    </section>

    <section class="compare-section" id="quickCompare">
      <h3>So sánh tổng quát nhanh</h3>
      ${renderCompareTable(selectedProducts, [
    ['Màn hình', p => getSpecs(p).screen],
    ['Chip', p => getSpecs(p).chip],
    ['RAM', p => getSpecs(p).ram],
    ['ROM', p => getSpecs(p).rom],
    ['Camera', p => getSpecs(p).camera],
    ['Pin', p => getSpecs(p).battery],
    ['Sạc', p => getSpecs(p).charge]
  ])}
    </section>

    <section class="compare-section" id="memoryCompare">
      <h3>Cấu hình bộ nhớ</h3>
      ${renderCompareTable(selectedProducts, [
    ['RAM', p => getSpecs(p).memory.ram],
    ['Bộ nhớ trong', p => getSpecs(p).memory.storage],
    ['Thẻ nhớ', p => getSpecs(p).memory.card]
  ])}
    </section>

    <section class="compare-section" id="displayCameraCompare">
      <h3>Camera, màn hình</h3>
      ${renderCompareTable(selectedProducts, [
    ['Màn hình', p => getSpecs(p).displayCamera.display],
    ['Camera sau', p => getSpecs(p).displayCamera.rearCamera],
    ['Camera trước', p => getSpecs(p).displayCamera.frontCamera]
  ])}
    </section>

    <section class="compare-section" id="batteryCompare">
      <h3>Pin, sạc</h3>
      ${renderCompareTable(selectedProducts, [
    ['Dung lượng pin', p => getSpecs(p).batteryCharge.battery],
    ['Sạc nhanh', p => getSpecs(p).batteryCharge.charge],
    ['Sạc không dây', p => getSpecs(p).batteryCharge.wireless]
  ])}
    </section>

    <section class="compare-section" id="utilityCompare">
      <h3>Tiện ích</h3>
      ${renderCompareTable(selectedProducts, [
    ['Bảo mật', p => getSpecs(p).utilities.security],
    ['Kháng nước', p => getSpecs(p).utilities.waterResistant],
    ['Tính năng đặc biệt', p => getSpecs(p).utilities.special]
  ])}
    </section>

    <section class="compare-section" id="connectCompare">
      <h3>Kết nối</h3>
      ${renderCompareTable(selectedProducts, [
    ['SIM', p => getSpecs(p).connection.sim],
    ['Mạng di động', p => getSpecs(p).connection.network],
    ['Cổng sạc', p => getSpecs(p).connection.port]
  ])}
    </section>

    <section class="compare-section" id="designCompare">
      <h3>Thiết kế, vật liệu</h3>
      ${renderCompareTable(selectedProducts, [
    ['Vật liệu', p => getSpecs(p).design.material],
    ['Trọng lượng', p => getSpecs(p).design.weight],
    ['Màu sắc', p => getSpecs(p).design.color]
  ])}
    </section>
  `;
}

function renderCompareTable(selectedProducts, rows) {
  return `
    <div class="compare-table compare-count-${selectedProducts.length}">
      <div class="compare-row compare-row-head">
        <div class="compare-cell compare-label">Thông số</div>
        ${selectedProducts.map(product => `
          <div class="compare-cell">${product.name}</div>
        `).join('')}
      </div>

      ${rows.map(row => `
        <div class="compare-row">
          <div class="compare-cell compare-label">${row[0]}</div>
          ${selectedProducts.map(product => `
            <div class="compare-cell">${row[1](product)}</div>
          `).join('')}
        </div>
      `).join('')}
    </div>
  `;
}

function openCompareModal() {
  if (state.comparingProducts.length < 2) {
    showToast('Bạn cần chọn ít nhất 2 sản phẩm để so sánh', 'warning');
    return;
  }

  renderCompareModal();
  setupCompareSmoothScroll();

  const compareModal = document.getElementById('compareModal');
  if (compareModal) {
    compareModal.classList.add('active');
    document.body.classList.add('modal-open');
  }
}

function closeCompareModal() {
  const compareModal = document.getElementById('compareModal');
  if (compareModal) {
    compareModal.classList.remove('active');
    document.body.classList.remove('modal-open');
  }
}

function renderComparisonContent() {
  const comparisonContent = document.getElementById('comparisonContent');
  if (!comparisonContent) return;

  const selectedProducts = state.comparingProducts
    .map(id => products.find(product => product.id === id))
    .filter(Boolean);

  if (selectedProducts.length === 0) {
    comparisonContent.innerHTML = `
      <p class="empty-compare">Chưa có sản phẩm nào để so sánh.</p>
    `;
    return;
  }

  comparisonContent.innerHTML = `
    <div class="comparison-list">
      ${selectedProducts.map(product => `
        <div class="comparison-item">
          <button class="remove-compare-btn" onclick="handleCompareToggle('${product.id}')">×</button>
          <img src="${product.image}" alt="${product.name}" class="comparison-img">
          <h4>${product.name}</h4>
          <p><strong>Hãng:</strong> ${product.brand}</p>
          <p><strong>Giá:</strong> ${formatPrice(product.price)}</p>
          <p><strong>Giá gốc:</strong> ${formatPrice(product.msrp)}</p>
          <p><strong>Đánh giá:</strong> ${product.rating}/5 ⭐</p>
          <p><strong>Lượt đánh giá:</strong> ${product.reviews}</p>
        </div>
      `).join('')}
    </div>
  `;
}

// ==================== EVENT HANDLERS ====================
function handleBrandClick(brandId) {
  console.log('Brand clicked:', brandId);
  state.activeTab = brandId;
  renderTabs();
  renderProducts();
}

function handleTabChange(tabId) {
  console.log('Tab changed:', tabId);
  state.activeTab = tabId;
  renderTabs();
  renderProducts();
}

function handleCompareToggle(productId) {
  const product = products.find(p => p.id === productId);
  if (!product) return;

  if (state.comparingProducts.includes(productId)) {
    state.comparingProducts = state.comparingProducts.filter(id => id !== productId);
    showToast(`Đã bỏ ${product.name} khỏi so sánh`, 'info');
  } else {
    if (state.comparingProducts.length >= 3) {
      showToast('Bạn chỉ có thể so sánh tối đa 3 sản phẩm', 'warning');
      return;
    }

    state.comparingProducts.push(productId);
    showToast(`Đã thêm ${product.name} vào giỏ so sánh`, 'success');
  }

  saveShopState();
  renderProducts();
  renderCompareMiniCart();
}

function handleProductClick(productId) {
  window.location.href = `product-detail.html?id=${productId}`;
}

function renderProducts() {
  const filtered = filterProducts();
  const productGrid = document.getElementById('productGrid');
  const productCount = document.getElementById('productCount');

  if (!productGrid || !productCount) return;

  productCount.textContent = `Hiển thị ${filtered.length} sản phẩm`;

  productGrid.innerHTML = filtered.map(product => {
    const discount = product.msrp - product.price;
    const isComparing = state.comparingProducts.includes(product.id);
    const stock = getProductAvailableStock(product);
    const inCart = state.cart[product.id] || 0;
    const isOutOfStock = stock <= 0;
    const isMaxedInCart = !isOutOfStock && inCart >= stock;

    let btnText = 'Mua ngay';
    if (isOutOfStock) btnText = 'Hết hàng';
    else if (isMaxedInCart) btnText = `Đã chọn tối đa (${inCart}/${stock})`;

    return `
      <div class="product-card" onclick="handleProductClick('${product.id}')" style="${isOutOfStock ? 'opacity:0.85;' : ''}">
        <div class="product-image-container">
          <img src="${product.image}" alt="${product.name}" class="product-image" loading="lazy">
          <button class="compare-btn ${isComparing ? 'active' : ''}" 
                  onclick="event.stopPropagation(); handleCompareToggle('${product.id}')">
            ${isComparing ? '✓' : '+'}
          </button>
          ${isOutOfStock ? `
            <div class="discount-badge" style="background:#4b5563;">
              Hết hàng
            </div>
          ` : (discount > 0 ? `
            <div class="discount-badge">
              -${Math.round(discount / 1000000)}tr
            </div>
          ` : '')}
        </div>
        
        <div class="product-info">
          <h3 class="product-name">${product.name}</h3>
          
          <div class="product-price-section">
            <div class="price-row">
              <span class="product-price">${formatPrice(product.price)}</span>
              ${product.msrp > product.price ? `
                <span class="product-msrp">${formatPrice(product.msrp)}</span>
              ` : ''}
            </div>
            <div style="font-size:12px;font-weight:600;margin-top:4px;color:${isOutOfStock ? '#dc2626' : '#15803d'};">
              ${isOutOfStock ? '● Tạm hết hàng' : `● Còn ${stock} máy trong kho`}
            </div>
          </div>
          
          <div class="product-rating">
            <div class="stars">
              ${generateStars(product.rating)}
            </div>
            <span class="review-count">(${product.reviews})</span>
          </div>
          
          <div class="buy-btn-container">
            <button class="buy-btn"
              ${isOutOfStock || isMaxedInCart ? 'disabled' : ''}
              style="${isOutOfStock || isMaxedInCart ? 'background:#e5e7eb;color:#6b7280;cursor:not-allowed;' : ''}"
              onclick="event.stopPropagation(); handleBuyClick('${product.id}')">
              ${btnText}
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function removeCartItem(productId) {
  delete state.cart[productId];

  saveShopState();
  updateCartCount();
  renderCartMiniPanel();
  renderProducts();

  showToast('Đã xóa sản phẩm khỏi giỏ hàng', 'info');
}

function handleBuyClick(productId) {
  const product = products.find(p => p.id === productId);
  if (!product) return;

  const stock = getProductAvailableStock(product);
  const currentQty = state.cart[productId] || 0;

  if (stock <= 0) {
    showToast(`${product.name} hiện đã hết hàng!`, 'warning');
    renderProducts();
    return;
  }

  if (currentQty >= stock) {
    showToast(`Kho chỉ còn ${stock} máy ${product.name}, không thể thêm vượt tồn!`, 'warning');
    renderProducts();
    return;
  }

  state.cart[productId] = currentQty + 1;

  saveShopState();
  updateCartCount();
  renderCartMiniPanel();
  renderProducts();

  showToast(`Đã thêm ${product.name} vào giỏ hàng (${state.cart[productId]}/${stock})`, 'success');
}

function handleSearch(event) {
  state.searchQuery = event.target.value;
  console.log('Search:', state.searchQuery);
  renderProducts();
}

function toggleComparison() {
  const tray = document.getElementById('comparisonTray');
  if (!tray) return;

  renderComparisonContent();
  tray.classList.toggle('open');
}

function showCart() {
  window.location.href = 'cart.html';
}

// ==================== INITIALIZATION ====================
function init() {
  const savedProducts = JSON.parse(localStorage.getItem('tm_products') || 'null');
  if (savedProducts && Array.isArray(savedProducts)) {
    products.length = 0;
    products.push(...savedProducts);
  } else {
    localStorage.setItem('tm_products', JSON.stringify(products));
  }
  console.log('🚀 TechMobile initialized!');

  renderBrands();
  renderTabs();
  renderProducts();
  updateCartCount();
  renderCartMiniPanel();
  renderCompareMiniCart();

  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', handleSearch);
  }

  const cartBtn = document.querySelector('.cart-btn');
  if (cartBtn) {
    cartBtn.addEventListener('click', showCart);
  }

  const compareModal = document.getElementById('compareModal');
  if (compareModal) {
    compareModal.addEventListener('click', function (event) {
      if (event.target === compareModal) {
        closeCompareModal();
      }
    });
  }

  console.log('✅ All event listeners attached');
}

// ==================== START APPLICATION ====================
// Wait for DOM to be ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// Export functions to window for inline onclick handlers
window.handleBrandClick = handleBrandClick;
window.handleTabChange = handleTabChange;
window.handleCompareToggle = handleCompareToggle;
window.openCompareModal = openCompareModal;
window.closeCompareModal = closeCompareModal;
window.handleProductClick = handleProductClick;
window.handleBuyClick = handleBuyClick;
window.removeCartItem = removeCartItem;
window.openCompareModal = openCompareModal;
window.closeCompareModal = closeCompareModal;

// ========= Đăng nhập ================== 
// ==================== AUTH SYSTEM ====================
// ========= Đăng nhập ================== 
// ==================== AUTH SYSTEM ====================
const DEFAULT_USERS = [
  { username: 'admin', email: 'admin@techmobile.vn', password: '123456', role: 'admin', roleLabel: 'Quản trị viên' },
  { username: 'staff', email: 'staff@techmobile.vn', password: '123456', role: 'staff', roleLabel: 'Nhân viên' },
  { username: 'viet', email: 'viet@gmail.com', password: '123456', role: 'customer', roleLabel: 'Khách hàng' }
];

let currentUser = null;

function initDefaultUsers() {
  const existing = JSON.parse(localStorage.getItem('users') || '[]');
  if (existing.length === 0) {
    localStorage.setItem('users', JSON.stringify(DEFAULT_USERS));
  }
}

function updateUserDisplay() {
  const userDisplay = document.getElementById('userDisplay');
  const headerRight = document.querySelector('.header-right');
  if (!userDisplay || !headerRight) return;

  // Xóa các nút động cũ trước khi render lại
  headerRight.querySelectorAll('.dynamic-auth-btn').forEach(el => el.remove());

  if (currentUser) {
    userDisplay.innerHTML = `${currentUser.username} <small style="color:#D70018;font-weight:700;">(${currentUser.role})</small>`;

    const cartBtn = headerRight.querySelector('.cart-btn');

    if (currentUser.role === 'admin' || currentUser.role === 'staff') {
      const adminBtn = document.createElement('button');
      adminBtn.className = 'login-btn dynamic-auth-btn';
      adminBtn.style.cssText = 'background:#18181b;color:#FDD835;padding:6px 12px;border-radius:999px;font-weight:700;';
      adminBtn.textContent = '⚙️ Admin Panel';
      adminBtn.onclick = () => { window.location.href = 'admin.html'; };
      headerRight.insertBefore(adminBtn, cartBtn);
    }

    const orderBtn = document.createElement('button');
    orderBtn.className = 'login-btn dynamic-auth-btn';
    orderBtn.style.cssText = 'background:#fff;padding:6px 12px;border-radius:999px;font-weight:600;';
    orderBtn.textContent = '🕒 Đơn hàng';
    orderBtn.onclick = () => { window.location.href = 'cart.html?tab=orders'; };
    headerRight.insertBefore(orderBtn, cartBtn);

    const logoutBtn = document.createElement('button');
    logoutBtn.className = 'login-btn dynamic-auth-btn';
    logoutBtn.style.cssText = 'color:#D70018;font-weight:700;';
    logoutBtn.textContent = 'Đăng xuất';
    logoutBtn.onclick = handleLogout;
    headerRight.appendChild(logoutBtn);
  } else {
    userDisplay.textContent = 'Đăng nhập';
  }
}

function loadUser() {
  initDefaultUsers();
  const savedUser = localStorage.getItem('currentUser');
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
  }
  updateUserDisplay();
}

// ==================== MODAL FUNCTIONS ====================
function openLoginModal() {
  if (currentUser) {
    handleLogout();
    return;
  }
  const modal = document.getElementById('loginModal');
  if (modal) {
    modal.classList.add('active');
    showLogin();
  }
}

function closeLoginModal() {
  const modal = document.getElementById('loginModal');
  if (modal) {
    modal.classList.remove('active');
    document.querySelectorAll('.auth-form input').forEach(input => {
      input.value = '';
    });
  }
}

function showLogin(event) {
  if (event) event.preventDefault();
  document.getElementById('loginForm').style.display = 'block';
  document.getElementById('registerForm').style.display = 'none';
  document.getElementById('forgotPasswordForm').style.display = 'none';
}

function showRegister(event) {
  if (event) event.preventDefault();
  document.getElementById('loginForm').style.display = 'none';
  document.getElementById('registerForm').style.display = 'block';
  document.getElementById('forgotPasswordForm').style.display = 'none';
}

function showForgotPassword(event) {
  if (event) event.preventDefault();
  document.getElementById('loginForm').style.display = 'none';
  document.getElementById('registerForm').style.display = 'none';
  document.getElementById('forgotPasswordForm').style.display = 'block';
}

// ==================== AUTH HANDLERS ====================
function handleLogin(event) {
  event.preventDefault();

  const identifier = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;

  initDefaultUsers();
  const users = JSON.parse(localStorage.getItem('users') || '[]');

  const user = users.find(
    u => (u.username.toLowerCase() === identifier.toLowerCase() || u.email.toLowerCase() === identifier.toLowerCase()) && u.password === password
  );

  if (user) {
    currentUser = {
      username: user.username,
      email: user.email,
      role: user.role || 'customer',
      roleLabel: user.roleLabel || 'Khách hàng'
    };

    localStorage.setItem('currentUser', JSON.stringify(currentUser));
    showSuccessMessage(`Đăng nhập thành công (${currentUser.roleLabel})! 🎉`);
    updateUserDisplay();

    setTimeout(() => {
      closeLoginModal();
      // Nếu muốn tự nhảy sang admin.html khi đăng nhập admin/staff thì bỏ dấu // ở 3 dòng dưới:
      // if (currentUser.role === 'admin' || currentUser.role === 'staff') {
      //   window.location.href = 'admin.html';
      // }
    }, 800);
  } else {
    alert('❌ Tên đăng nhập/email hoặc mật khẩu không đúng!');
  }
}

function handleRegister(event) {
  event.preventDefault();

  const username = document.getElementById('registerUsername').value.trim();
  const email = document.getElementById('registerEmail').value.trim();
  const password = document.getElementById('registerPassword').value;
  const confirmPassword = document.getElementById('registerConfirmPassword').value;

  if (password !== confirmPassword) {
    alert('❌ Mật khẩu xác nhận không khớp!');
    return;
  }

  if (password.length < 6) {
    alert('❌ Mật khẩu phải có ít nhất 6 ký tự!');
    return;
  }

  initDefaultUsers();
  const users = JSON.parse(localStorage.getItem('users') || '[]');

  if (users.find(u => u.username.toLowerCase() === username.toLowerCase())) {
    alert('❌ Tên đăng nhập đã tồn tại!');
    return;
  }

  if (users.find(u => u.email.toLowerCase() === email.toLowerCase())) {
    alert('❌ Email đã được đăng ký!');
    return;
  }

  users.push({
    username,
    email,
    password,
    role: 'customer',
    roleLabel: 'Khách hàng',
    createdAt: new Date().toISOString()
  });

  localStorage.setItem('users', JSON.stringify(users));
  showSuccessMessage('Đăng ký thành công! Vui lòng đăng nhập 🎉');

  setTimeout(() => {
    showLogin();
    document.getElementById('loginUsername').value = username;
  }, 1000);
}

function handleForgotPassword(event) {
  event.preventDefault();

  const email = document.getElementById('forgotEmail').value.trim();
  initDefaultUsers();
  const users = JSON.parse(localStorage.getItem('users') || '[]');
  const user = users.find(u => u.email.toLowerCase() === email.toLowerCase());

  if (user) {
    showSuccessMessage('📧 Đã tìm thấy tài khoản!');
    setTimeout(() => {
      alert(`Mật khẩu của tài khoản "${user.username}" là: ${user.password}`);
      showLogin();
    }, 800);
  } else {
    alert('❌ Email không tồn tại trong hệ thống!');
  }
}

function handleLogout() {
  if (confirm(`Bạn có chắc muốn đăng xuất khỏi tài khoản ${currentUser.username}?`)) {
    currentUser = null;
    localStorage.removeItem('currentUser');
    updateUserDisplay();
    showToast('Đã đăng xuất thành công!', 'info');
  }
}

function showSuccessMessage(message) {
  const forms = document.querySelectorAll('.auth-form');
  forms.forEach(form => {
    const existingMsg = form.querySelector('.success-message');
    if (existingMsg) existingMsg.remove();

    if (form.style.display !== 'none') {
      const successDiv = document.createElement('div');
      successDiv.className = 'success-message';
      successDiv.textContent = message;
      form.insertBefore(successDiv, form.firstChild);
      setTimeout(() => successDiv.remove(), 3000);
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  loadUser();

  window.openLoginModal = openLoginModal;
  window.closeLoginModal = closeLoginModal;
  window.showLogin = showLogin;
  window.showRegister = showRegister;
  window.showForgotPassword = showForgotPassword;
  window.handleLogin = handleLogin;
  window.handleRegister = handleRegister;
  window.handleLogout = handleLogout;
});

function setupCompareSmoothScroll() {
  const sideNavLinks = document.querySelectorAll('.compare-side-nav a');
  const modalContent = document.querySelector('.compare-modal-content');

  if (!modalContent) return;

  sideNavLinks.forEach(link => {
    link.addEventListener('click', function (event) {
      event.preventDefault();

      const targetId = this.getAttribute('href');
      const targetSection = document.querySelector(targetId);

      if (!targetSection) return;

      const topPosition = targetSection.offsetTop - 16;

      modalContent.scrollTo({
        top: topPosition,
        behavior: 'smooth'
      });
    });
  });
}