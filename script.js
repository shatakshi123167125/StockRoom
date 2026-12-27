
/* =========================================
   STOCKROOM — JAVASCRIPT
   Local browser-based prototype
========================================= */

const $ = id => document.getElementById(id);

const STORAGE_KEY = "stockroom_users_v1";
const SESSION_KEY = "stockroom_session_v1";

let users = loadUsers();
let currentUser = null;
let shopData = null;
let cart = [];
let isRegistering = false;


/* =========================================
   STORAGE
========================================= */

function loadUsers() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveUsers() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
}

function saveShopData() {
  if (!currentUser || !shopData) return;

  const user = users.find(u => u.id === currentUser.id);

  if (user) {
    user.shopData = shopData;
    saveUsers();
  }
}

function createId() {
  return Date.now().toString(36) +
    Math.random().toString(36).substring(2, 9);
}

function formatMoney(amount) {
  return "₹" + Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function todayKey() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

function formatDate(date) {
  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}


/* =========================================
   AUTHENTICATION
========================================= */

// This is local demo authentication only.
// Browser storage is not a secure account system.

async function hashPassword(password, salt) {
  if (!window.crypto?.subtle) {
    throw new Error(
      "Secure browser hashing is unavailable. Open StockRoom using HTTPS or localhost."
    );
  }

  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: encoder.encode(salt),
      iterations: 100000,
      hash: "SHA-256"
    },
    key,
    256
  );

  return Array.from(new Uint8Array(bits))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

function showAuthMessage(message, success = false) {
  $("authMessage").textContent = message;
  $("authMessage").style.color = success ? "#239b68" : "#dc5555";
}

function setAuthMode(register) {
  isRegistering = register;

  $("registerFields").classList.toggle("hidden", !register);
  $("confirmPasswordField").classList.toggle("hidden", !register);

  $("authTitle").textContent = register
    ? "Create your account"
    : "Welcome back";

  $("authSubtitle").textContent = register
    ? "Set up your shop workspace."
    : "Sign in to manage your shop.";

  $("authSubmit").textContent = register
    ? "Create account"
    : "Sign in";

  $("switchText").textContent = register
    ? "Already have an account?"
    : "Don't have an account?";

  $("switchAuth").textContent = register
    ? "Sign in"
    : "Create account";

  $("authPassword").value = "";
  $("confirmPassword").value = "";
  showAuthMessage("");
}

$("switchAuth").addEventListener("click", () => {
  setAuthMode(!isRegistering);
});

$("togglePassword").addEventListener("click", () => {
  const field = $("authPassword");

  field.type = field.type === "password"
    ? "text"
    : "password";

  $("togglePassword").textContent =
    field.type === "password" ? "Show" : "Hide";
});

$("authForm").addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("authEmail").value.trim().toLowerCase();
  const password = $("authPassword").value;

  if (!email || !password) {
    showAuthMessage("Please complete all required fields.");
    return;
  }

  if (password.length < 6) {
    showAuthMessage("Password must be at least 6 characters.");
    return;
  }

  const submitButton = $("authSubmit");
  submitButton.disabled = true;
  submitButton.textContent = "Please wait...";

  try {
    if (isRegistering) {
      await registerAccount(email, password);
    } else {
      await loginAccount(email, password);
    }
  } catch (error) {
    showAuthMessage(error.message || "Something went wrong.");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = isRegistering
      ? "Create account"
      : "Sign in";
  }
});

async function registerAccount(email, password) {
  const owner = $("ownerName").value.trim();
  const shop = $("shopName").value.trim();
  const phone = $("shopPhone").value.trim();
  const address = $("shopAddress").value.trim();
  const category = $("shopCategory").value;

  const confirm = $("confirmPassword").value;

  if (!owner || !shop || !phone || !address || !category) {
    throw new Error("Please complete all shop details.");
  }

  if (password !== confirm) {
    throw new Error("Passwords do not match.");
  }

  if (users.some(u => u.email === email)) {
    throw new Error("An account with this email already exists.");
  }

  const salt = createId();
  const passwordHash = await hashPassword(password, salt);

  const newUser = {
    id: createId(),
    email,
    salt,
    passwordHash,

    shopData: {
      profile: {
        owner,
        shop,
        phone,
        address,
        category
      },

      products: [],
      sales: []
    }
  };

  users.push(newUser);
  saveUsers();

  showAuthMessage("Account created successfully!", true);

  openAccount(newUser);
}

async function loginAccount(email, password) {
  const user = users.find(u => u.email === email);

  if (!user) {
    throw new Error("Account not found. Please register first.");
  }

  const hash = await hashPassword(password, user.salt);

  if (hash !== user.passwordHash) {
    throw new Error("Incorrect password.");
  }

  openAccount(user);
}

function openAccount(user) {
  currentUser = user;
  shopData = user.shopData || {
    profile: {},
    products: [],
    sales: []
  };

  shopData.products ||= [];
  shopData.sales ||= [];
  shopData.profile ||= {};

  cart = [];

  localStorage.setItem(SESSION_KEY, user.id);

  saveShopData();

  $("authScreen").classList.add("hidden");
  $("app").classList.remove("hidden");

  updateProfileDisplay();
  updateSettingsForm();
  updateDashboard();
  updateDate();

  navigate("dashboard");
}

function logout() {
  saveShopData();

  currentUser = null;
  shopData = null;
  cart = [];

  localStorage.removeItem(SESSION_KEY);

  $("app").classList.add("hidden");
  $("authScreen").classList.remove("hidden");

  $("authForm").reset();
  setAuthMode(false);
}

$("logoutBtn").addEventListener("click", () => {
  showMessage(
    "Log out?",
    "Your saved shop data will remain in this browser.",
    () => logout()
  );
});

// Restore local session.
function restoreSession() {
  const session = localStorage.getItem(SESSION_KEY);

  if (!session) return;

  const user = users.find(u => u.id === session);

  if (user) {
    openAccount(user);
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}


/* =========================================
   PROFILE
========================================= */

function updateProfileDisplay() {
  const profile = shopData.profile;

  const owner = profile.owner || "Shopkeeper";
  const shop = profile.shop || "My Shop";

  $("sidebarOwner").textContent = owner;
  $("sidebarShop").textContent = shop;

  $("welcomeOwner").textContent = owner.split(" ")[0];

  const initial = owner.charAt(0).toUpperCase() || "S";

  $("sidebarAvatar").textContent = initial;
  $("topbarAvatar").textContent = initial;
}

function updateSettingsForm() {
  const profile = shopData.profile;

  $("settingsOwner").value = profile.owner || "";
  $("settingsShop").value = profile.shop || "";
  $("settingsPhone").value = profile.phone || "";
  $("settingsAddress").value = profile.address || "";
  $("settingsCategory").value = profile.category || "Other";
}

$("settingsForm").addEventListener("submit", event => {
  event.preventDefault();

  shopData.profile = {
    owner: $("settingsOwner").value.trim(),
    shop: $("settingsShop").value.trim(),
    phone: $("settingsPhone").value.trim(),
    address: $("settingsAddress").value.trim(),
    category: $("settingsCategory").value
  };

  saveShopData();
  updateProfileDisplay();

  $("settingsMessage").textContent = "Changes saved successfully!";
  $("settingsMessage").style.color = "#239b68";
});


/* =========================================
   NAVIGATION
========================================= */

const pageNames = {
  dashboard: "Dashboard",
  inventory: "Inventory",
  billing: "Billing",
  sales: "Sales History",
  reports: "Reports",
  settings: "Settings"
};

function navigate(page) {
  if (!pageNames[page]) return;

  document.querySelectorAll(".page").forEach(section => {
    section.classList.remove("active");
  });

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === page
    );
  });

  $(page + "Page").classList.add("active");

  $("pageHeading").textContent = pageNames[page];
  $("breadcrumbPage").textContent = pageNames[page];

  if (page === "dashboard") updateDashboard();
  if (page === "inventory") renderInventory();
  if (page === "billing") renderBillingProducts();
  if (page === "sales") renderSales();
  if (page === "reports") updateReports();
  if (page === "settings") updateSettingsForm();
}

document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    navigate(button.dataset.page);
  });
});

document.querySelectorAll("[data-go]").forEach(button => {
  button.addEventListener("click", () => {
    navigate(button.dataset.go);
  });
});

function updateDate() {
  $("todayDate").textContent = new Date().toLocaleDateString(
    "en-IN",
    {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric"
    }
  );
}


/* =========================================
   MESSAGE MODAL
========================================= */

let messageCallback = null;

function showMessage(title, message, callback = null) {
  $("messageTitle").textContent = title;
  $("messageText").textContent = message;

  messageCallback = callback;

  $("messageModal").classList.remove("hidden");
}

$("messageOkBtn").addEventListener("click", () => {
  $("messageModal").classList.add("hidden");

  if (messageCallback) {
    const callback = messageCallback;
    messageCallback = null;
    callback();
  }
});


/* =========================================
   MODAL CONTROLS
========================================= */

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => {
    $(button.dataset.close).classList.add("hidden");
  });
});

document.querySelectorAll(".modal-overlay").forEach(overlay => {
  overlay.addEventListener("click", event => {
    if (event.target === overlay) {
      overlay.classList.add("hidden");
    }
  });
});


/* =========================================
   INVENTORY
========================================= */

$("addProductBtn").addEventListener("click", () => {
  openProductModal();
});

function openProductModal(product = null) {
  $("productForm").reset();

  $("editProductId").value = product?.id || "";

  $("productModalTitle").textContent = product
    ? "Edit product"
    : "Add product";

  if (product) {
    $("productName").value = product.name;
    $("productCategory").value = product.category;
    $("productQuantity").value = product.quantity;
    $("productThreshold").value = product.threshold;
    $("productCost").value = product.cost;
    $("productSelling").value = product.selling;
  } else {
    $("productThreshold").value = 5;
  }

  $("productModal").classList.remove("hidden");
}

$("productForm").addEventListener("submit", event => {
  event.preventDefault();

  const id = $("editProductId").value;

  const quantity = Number($("productQuantity").value);
  const threshold = Number($("productThreshold").value);
  const cost = Number($("productCost").value);
  const selling = Number($("productSelling").value);

  if (
    !Number.isFinite(quantity) ||
    !Number.isFinite(cost) ||
    !Number.isFinite(selling) ||
    !Number.isFinite(threshold) ||
    quantity < 0 ||
    cost < 0 ||
    selling < 0 ||
    threshold < 0
  ) {
    showMessage("Invalid values", "Please enter valid non-negative numbers.");
    return;
  }

  const product = {
    id: id || createId(),
    name: $("productName").value.trim(),
    category: $("productCategory").value.trim(),
    quantity,
    threshold,
    cost,
    selling
  };

  if (!product.name || !product.category) {
    showMessage("Missing details", "Please enter a product name and category.");
    return;
  }

  if (id) {
    const index = shopData.products.findIndex(p => p.id === id);

    if (index !== -1) {
      shopData.products[index] = product;
    }
  } else {
    shopData.products.push(product);
  }

  saveShopData();

  $("productModal").classList.add("hidden");

  renderInventory();
  updateDashboard();
  renderBillingProducts();
});

function getStockStatus(product) {
  if (product.quantity <= 0) {
    return '<span class="status out">Out of stock</span>';
  }

  if (product.quantity <= product.threshold) {
    return '<span class="status low">Low stock</span>';
  }

  return '<span class="status good">In stock</span>';
}

function renderInventory() {
  const search = $("inventorySearch").value.toLowerCase();
  const category = $("categoryFilter").value;

  const products = shopData.products.filter(product => {
    const matchesSearch =
      product.name.toLowerCase().includes(search) ||
      product.category.toLowerCase().includes(search);

    const matchesCategory =
      !category || product.category === category;

    return matchesSearch && matchesCategory;
  });

  const categories = [
    ...new Set(shopData.products.map(p => p.category))
  ];

  $("categoryFilter").innerHTML =
    '<option value="">All categories</option>' +
    categories.map(c =>
      `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`
    ).join("");

  $("categoryFilter").value = category;

  if (!products.length) {
    $("inventoryTable").innerHTML =
      '<tr><td colspan="7" class="empty-state">No products found.</td></tr>';
    return;
  }

  $("inventoryTable").innerHTML = products.map(product => `
    <tr>
      <td><strong>${escapeHTML(product.name)}</strong></td>
      <td>${escapeHTML(product.category)}</td>
      <td>${product.quantity}</td>
      <td>${formatMoney(product.cost)}</td>
      <td>${formatMoney(product.selling)}</td>
      <td>${getStockStatus(product)}</td>
      <td>
        <button class="action-btn" data-edit="${product.id}">Edit</button>
        <button class="action-btn delete" data-delete="${product.id}">Delete</button>
      </td>
    </tr>
  `).join("");

  document.querySelectorAll("[data-edit]").forEach(button => {
    button.addEventListener("click", () => {
      const product = shopData.products.find(
        p => p.id === button.dataset.edit
      );

      if (product) openProductModal(product);
    });
  });

  document.querySelectorAll("[data-delete]").forEach(button => {
    button.addEventListener("click", () => {
      const product = shopData.products.find(
        p => p.id === button.dataset.delete
      );

      if (!product) return;

      showMessage(
        "Delete product?",
        `Remove ${product.name} from your inventory?`,
        () => {
          shopData.products = shopData.products.filter(
            p => p.id !== product.id
          );

          cart = cart.filter(item => item.productId !== product.id);

          saveShopData();
          renderInventory();
          renderBillingProducts();
          renderCart();
          updateDashboard();
        }
      );
    });
  });
}

$("inventorySearch").addEventListener("input", renderInventory);
$("categoryFilter").addEventListener("change", renderInventory);


/* =========================================
   BILLING — PRODUCT SELECTION
========================================= */

function renderBillingProducts() {
  const search = $("billingSearch").value.toLowerCase();

  const products = shopData.products.filter(p =>
    p.name.toLowerCase().includes(search) &&
    p.quantity > 0
  );

  if (!products.length) {
    $("billingProductList").innerHTML =
      '<div class="empty-state">No available products found.</div>';
    return;
  }

  $("billingProductList").innerHTML = products.map(product => `
    <div class="billing-product">
      <div>
        <strong>${escapeHTML(product.name)}</strong>
        <small>${formatMoney(product.selling)} · ${product.quantity} available</small>
      </div>

      <button class="add-cart-btn" data-add-cart="${product.id}">
        + Add
      </button>
    </div>
  `).join("");

  document.querySelectorAll("[data-add-cart]").forEach(button => {
    button.addEventListener("click", () => {
      addToCart(button.dataset.addCart);
    });
  });
}

$("billingSearch").addEventListener("input", renderBillingProducts);

function addToCart(productId) {
  const product = shopData.products.find(p => p.id === productId);

  if (!product) return;

  const existing = cart.find(item => item.productId === productId);

  if (existing) {
    if (existing.quantity >= product.quantity) {
      showMessage("Stock limit", "You cannot add more than the available stock.");
      return;
    }

    existing.quantity++;
  } else {
    cart.push({
      productId,
      name: product.name,
      price: product.selling,
      quantity: 1
    });
  }

  renderCart();
}


/* =========================================
   BILLING — CART
========================================= */

function getSubtotal() {
  return cart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );
}

function getDiscount() {
  return Math.max(0, Number($("billDiscount").value) || 0);
}

function getTotal() {
  return Math.max(0, getSubtotal() - getDiscount());
}

function renderCart() {
  if (!cart.length) {
    $("cartItems").innerHTML =
      '<div class="empty-state">Your cart is empty.</div>';
  } else {
    $("cartItems").innerHTML = cart.map(item => `
      <div class="cart-item">
        <div>
          <strong>${escapeHTML(item.name)}</strong>
          <small>${formatMoney(item.price * item.quantity)}</small>
        </div>

        <div class="cart-quantity">
          <button data-minus="${item.productId}">−</button>
          <span>${item.quantity}</span>
          <button data-plus="${item.productId}">+</button>
        </div>
      </div>
    `).join("");
  }

  document.querySelectorAll("[data-minus]").forEach(button => {
    button.addEventListener("click", () => {
      changeCartQuantity(button.dataset.minus, -1);
    });
  });

  document.querySelectorAll("[data-plus]").forEach(button => {
    button.addEventListener("click", () => {
      changeCartQuantity(button.dataset.plus, 1);
    });
  });

  $("billSubtotal").textContent = formatMoney(getSubtotal());
  $("billTotal").textContent = formatMoney(getTotal());
}

function changeCartQuantity(productId, amount) {
  const item = cart.find(i => i.productId === productId);
  const product = shopData.products.find(p => p.id === productId);

  if (!item || !product) return;

  const newQuantity = item.quantity + amount;

  if (newQuantity > product.quantity) {
    showMessage("Stock limit", "There isn't enough stock available.");
    return;
  }

  if (newQuantity <= 0) {
    cart = cart.filter(i => i.productId !== productId);
  } else {
    item.quantity = newQuantity;
  }

  renderCart();
}

$("billDiscount").addEventListener("input", () => {
  const discount = getDiscount();

  if (discount > getSubtotal()) {
    $("billDiscount").value = getSubtotal();
  }

  renderCart();
});

$("clearCartBtn").addEventListener("click", () => {
  cart = [];
  $("billDiscount").value = 0;
  renderCart();
});


/* =========================================
   COMPLETE SALE
========================================= */

$("completeSaleBtn").addEventListener("click", completeSale);

function completeSale() {
  if (!cart.length) {
    showMessage("Empty cart", "Add at least one product before completing a sale.");
    return;
  }

  const invalidItem = cart.find(item => {
    const product = shopData.products.find(p => p.id === item.productId);

    return !product || product.quantity < item.quantity;
  });

  if (invalidItem) {
    showMessage("Stock changed", "Please check your cart and available stock again.");
    renderBillingProducts();
    return;
  }

  const subtotal = getSubtotal();
  const discount = getDiscount();

  if (discount > subtotal) {
    showMessage("Invalid discount", "Discount cannot exceed the subtotal.");
    return;
  }

  const sale = {
    id: createId(),
    invoice: "INV-" + Date.now().toString().slice(-9),
    date: new Date().toISOString(),
    items: cart.map(item => ({ ...item })),
    subtotal,
    discount,
    total: subtotal - discount
  };

  // Deduct stock only after confirming the sale.
  cart.forEach(item => {
    const product = shopData.products.find(
      p => p.id === item.productId
    );

    product.quantity -= item.quantity;
  });

  shopData.sales.unshift(sale);

  saveShopData();

  cart = [];
  $("billDiscount").value = 0;

  renderCart();
  renderBillingProducts();
  renderInventory();
  updateDashboard();
  renderSales();
  updateReports();

  showMessage(
    "Sale completed!",
    `Invoice ${sale.invoice} has been generated.`
  );

  printInvoice(sale);
}


/* =========================================
   INVOICE PRINTING
========================================= */

function printInvoice(sale) {
  const profile = shopData.profile;

  const invoiceWindow = window.open("", "_blank", "width=750,height=850");

  if (!invoiceWindow) {
    showMessage(
      "Sale saved",
      "Your sale was saved. Allow popups in your browser to print invoices."
    );
    return;
  }

  const itemsHTML = sale.items.map(item => `
    <tr>
      <td>${escapeHTML(item.name)}</td>
      <td>${item.quantity}</td>
      <td>${formatMoney(item.price)}</td>
      <td>${formatMoney(item.price * item.quantity)}</td>
    </tr>
  `).join("");

  invoiceWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>${escapeHTML(sale.invoice)}</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          padding: 40px;
          color: #242321;
        }

        h1 { color: #f47721; margin-bottom: 5px; }
        p { color: #666; font-size: 13px; }
        table { width: 100%; border-collapse: collapse; margin-top: 35px; }
        th, td { padding: 13px 8px; text-align: left; border-bottom: 1px solid #eee; }
        th { background: #fff2e7; }
        .totals { margin-top: 30px; margin-left: auto; width: 260px; }
        .line { display: flex; justify-content: space-between; margin: 12px 0; }
        .total { font-size: 20px; font-weight: bold; color: #e56d1b; border-top: 1px solid #ddd; padding-top: 15px; }
        .footer { text-align: center; margin-top: 70px; color: #999; }
        @media print { body { padding: 15px; } }
      </style>
    </head>
    <body>

      <h1>${escapeHTML(profile.shop || "StockRoom Shop")}</h1>
      <p>${escapeHTML(profile.address || "")}</p>
      <p>Phone: ${escapeHTML(profile.phone || "Not provided")}</p>

      <hr>

      <h2>INVOICE</h2>
      <p>Invoice: ${escapeHTML(sale.invoice)}</p>
      <p>Date: ${formatDate(sale.date)}</p>

      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Quantity</th>
            <th>Price</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>${itemsHTML}</tbody>
      </table>

      <div class="totals">
        <div class="line">
          <span>Subtotal</span>
          <strong>${formatMoney(sale.subtotal)}</strong>
        </div>

        <div class="line">
          <span>Discount</span>
          <strong>${formatMoney(sale.discount)}</strong>
        </div>

        <div class="line total">
          <span>Total</span>
          <span>${formatMoney(sale.total)}</span>
        </div>
      </div>

      <div class="footer">
        <p>Thank you for shopping with us!</p>
        <p>Generated using StockRoom</p>
      </div>

      <script>
        window.onload = () => window.print();
      <\/script>

    </body>
    </html>
  `);

  invoiceWindow.document.close();
}


/* =========================================
   SALES HISTORY
========================================= */

function renderSales() {
  const search = $("salesSearch").value.toLowerCase();

  const sales = shopData.sales.filter(sale =>
    sale.invoice.toLowerCase().includes(search)
  );

  if (!sales.length) {
    $("salesTable").innerHTML =
      '<tr><td colspan="7" class="empty-state">No sales found.</td></tr>';
    return;
  }

  $("salesTable").innerHTML = sales.map(sale => `
    <tr>
      <td><strong>${escapeHTML(sale.invoice)}</strong></td>
      <td>${formatDate(sale.date)}</td>
      <td>${sale.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
      <td>${formatMoney(sale.subtotal)}</td>
      <td>${formatMoney(sale.discount)}</td>
      <td><strong>${formatMoney(sale.total)}</strong></td>
      <td>
        <button class="action-btn" data-print-sale="${sale.id}">Print</button>
      </td>
    </tr>
  `).join("");

  document.querySelectorAll("[data-print-sale]").forEach(button => {
    button.addEventListener("click", () => {
      const sale = shopData.sales.find(
        s => s.id === button.dataset.printSale
      );

      if (sale) printInvoice(sale);
    });
  });
}

$("salesSearch").addEventListener("input", renderSales);


/* =========================================
   DASHBOARD
========================================= */

function updateDashboard() {
  const products = shopData.products;
  const sales = shopData.sales;

  const totalUnits = products.reduce(
    (sum, p) => sum + p.quantity,
    0
  );

  const lowStock = products.filter(
    p => p.quantity <= p.threshold
  );

  const todaysSales = sales
    .filter(s => s.date.slice(0, 10) === todayKey())
    .reduce((sum, s) => sum + s.total, 0);

  $("totalProducts").textContent = products.length;
  $("stockUnits").textContent = totalUnits;
  $("todaySales").textContent = formatMoney(todaysSales);
  $("lowStockCount").textContent = lowStock.length;

  // Recent sales.
  const recent = sales.slice(0, 5);

  $("recentSales").innerHTML = recent.length
    ? `
      <table>
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Date</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          ${recent.map(s => `
            <tr>
              <td>${escapeHTML(s.invoice)}</td>
              <td>${formatDate(s.date)}</td>
              <td><strong>${formatMoney(s.total)}</strong></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `
    : '<div class="empty-state">No sales recorded yet.</div>';

  // Low stock list.
  $("lowStockList").innerHTML = lowStock.length
    ? lowStock.slice(0, 6).map(p => `
      <div class="billing-product">
        <div>
          <strong>${escapeHTML(p.name)}</strong>
          <small>${p.quantity} units remaining</small>
        </div>
        <span class="status ${p.quantity <= 0 ? "out" : "low"}">
          ${p.quantity <= 0 ? "Out of stock" : "Low"}
        </span>
      </div>
    `).join("")
    : '<div class="empty-state">Everything looks good.</div>';
}


/* =========================================
   REPORTS
========================================= */

function updateReports() {
  const sales = shopData.sales;
  const products = shopData.products;

  const totalSales = sales.reduce(
    (sum, sale) => sum + sale.total,
    0
  );

  const inventoryCost = products.reduce(
    (sum, product) => sum + product.cost * product.quantity,
    0
  );

  $("reportTotalSales").textContent = formatMoney(totalSales);
  $("reportTotalBills").textContent = sales.length;
  $("reportInventoryCost").textContent = formatMoney(inventoryCost);

  if (!sales.length) {
    $("salesOverview").textContent = "No sales data available yet.";
    return;
  }

  const dailySales = {};

  sales.forEach(sale => {
    const day = sale.date.slice(0, 10);

    dailySales[day] = (dailySales[day] || 0) + sale.total;
  });

  const days = Object.entries(dailySales)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 7);

  const max = Math.max(...days.map(d => d[1]), 1);

  $("salesOverview").innerHTML = days.map(([day, amount]) => `
    <div>
      <div style="display:flex;justify-content:space-between;margin-bottom:7px">
        <strong>${formatDate(day)}</strong>
        <span>${formatMoney(amount)}</span>
      </div>

      <div class="report-bar">
        <div class="report-bar-fill"
          style="width:${(amount / max) * 100}%">
        </div>
      </div>
    </div>
  `).join("");
}


/* =========================================
   CSV EXPORT
========================================= */

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}

$("exportReportBtn").addEventListener("click", () => {
  const rows = [
    ["Invoice", "Date", "Subtotal", "Discount", "Total"]
  ];

  shopData.sales.forEach(sale => {
    rows.push([
      sale.invoice,
      sale.date,
      sale.subtotal,
      sale.discount,
      sale.total
    ]);
  });

  const csv = rows.map(row =>
    row.map(value =>
      `"${String(value).replace(/"/g, '""')}"`
    ).join(",")
  ).join("\n");

  downloadFile(
    "\uFEFF" + csv,
    "stockroom-sales-report.csv",
    "text/csv;charset=utf-8;"
  );
});


/* =========================================
   DATA BACKUP
========================================= */

$("backupBtn").addEventListener("click", () => {
  const backup = {
    version: 1,
    shopData,
    exportedAt: new Date().toISOString()
  };

  downloadFile(
    JSON.stringify(backup, null, 2),
    "stockroom-backup.json",
    "application/json"
  );
});

$("restoreBtn").addEventListener("click", () => {
  $("restoreFile").click();
});

$("restoreFile").addEventListener("change", event => {
  const file = event.target.files[0];

  if (!file) return;

  const reader = new FileReader();

  reader.onload = () => {
    try {
      const backup = JSON.parse(reader.result);

      if (
        backup.version !== 1 ||
        !backup.shopData ||
        !Array.isArray(backup.shopData.products) ||
        !Array.isArray(backup.shopData.sales) ||
        !backup.shopData.profile
      ) {
        throw new Error("Invalid backup file.");
      }

      showMessage(
        "Restore backup?",
        "This will replace your current shop data with the selected backup.",
        () => {
          shopData = backup.shopData;

          saveShopData();
          updateProfileDisplay();
          updateSettingsForm();
          updateDashboard();
          renderInventory();
          renderSales();
          updateReports();
          renderBillingProducts();

          showMessage("Backup restored", "Your shop data has been restored.");
        }
      );

    } catch {
      showMessage(
        "Invalid backup",
        "This file is not a valid StockRoom backup."
      );
    }

    event.target.value = "";
  };

  reader.readAsText(file);
});


/* =========================================
   START APPLICATION
========================================= */

restoreSession();

