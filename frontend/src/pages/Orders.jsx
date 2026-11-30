import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Trash2, Eye, ShoppingBag, ShoppingCart, User, AlertCircle, CheckCircle, RefreshCw, X, ChevronRight, Check } from "lucide-react";
import api, { parseErrorDetail } from "../api";
import Modal from "../components/Modal";

// Phone numbers are compared by digits only, so "+91 98765-43210" equals "9876543210".
// If both numbers have 10+ digits, the last 10 digits decide (ignores a country code).
const digitsOnly = (v) => (v || "").replace(/\D/g, "");
const phonesMatch = (a, b) => {
  const da = digitsOnly(a);
  const db = digitsOnly(b);
  if (!da || !db) return false;
  if (da === db) return true;
  return da.length >= 10 && db.length >= 10 && da.slice(-10) === db.slice(-10);
};

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Modals
  // Dashboard quick actions link here with ?action=new to open the create form directly
  const [searchParams, setSearchParams] = useSearchParams();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(() => searchParams.get("action") === "new");
  useEffect(() => {
    if (searchParams.get("action") === "new") setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);

  // New Order Form state
  const [newOrderStep, setNewOrderStep] = useState(1); // 1: Customer, 2: Cart, 3: Confirm
  const [customerForm, setCustomerForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "No Address Provided"
  });
  const [customerErrors, setCustomerErrors] = useState({});
  const [matchedCustomer, setMatchedCustomer] = useState(null);
  const [cart, setCart] = useState([]); // Array of { product_id, quantity, product }
  
  // Selection helpers
  const [tempProductId, setTempProductId] = useState("");
  const [tempQuantity, setTempQuantity] = useState("1");
  const [formError, setFormError] = useState("");
  const [notification, setNotification] = useState(null);

  const fetchInitialData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ordersRes, customersRes, productsRes] = await Promise.all([
        api.get("/api/orders"),
        api.get("/api/customers"),
        api.get("/api/products")
      ]);
      setOrders(ordersRes.data);
      setCustomers(customersRes.data);
      setProducts(productsRes.data);
    } catch (err) {
      console.error(err);
      setError("Failed to fetch order history. Ensure the server is online.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  const triggerNotification = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 5000);
  };

  const handleOpenInvoice = (order) => {
    setSelectedOrder(order);
    setIsInvoiceModalOpen(true);
  };

  const handleOpenCreateOrder = () => {
    setNewOrderStep(1);
    setMatchedCustomer(null);
    setCustomerForm({ name: "", email: "", phone: "", address: "No Address Provided" });
    setCustomerErrors({});
    setCart([]);
    setTempProductId("");
    setTempQuantity("1");
    setFormError("");
    setIsCreateModalOpen(true);
  };

  // Phone number is the lookup key: an existing customer is matched by phone.
  const handlePhoneChange = (e) => {
    const phoneVal = e.target.value;
    setFormError("");

    const existing = phoneVal.trim()
      ? customers.find((c) => phonesMatch(c.phone, phoneVal))
      : null;

    if (existing) {
      setMatchedCustomer(existing);
      setCustomerForm({
        name: existing.name,
        email: existing.email,
        phone: phoneVal,
        address: existing.address,
      });
      setCustomerErrors({});
    } else {
      if (matchedCustomer) {
        // Typed away from a match: reset the auto-filled details
        setMatchedCustomer(null);
        setCustomerForm({ name: "", email: "", phone: phoneVal, address: "No Address Provided" });
      } else {
        setCustomerForm((prev) => ({ ...prev, phone: phoneVal }));
      }
      setCustomerErrors((prev) => ({
        ...prev,
        phone: phoneVal.trim() ? "" : "Phone number is required.",
      }));
    }
  };

  const handleCustomerFieldChange = (e) => {
    const { name, value } = e.target;
    setCustomerForm((prev) => ({ ...prev, [name]: value }));
    setFormError("");

    // Real-time validation
    let err = "";
    if (name === "name" && !value.trim()) {
      err = "Customer Name is required.";
    } else if (name === "email") {
      if (!value.trim()) {
        err = "Email address is required.";
      } else if (!/^[\w.-]+@[\w.-]+\.\w+$/.test(value.trim())) {
        err = "Invalid email address format.";
      }
    }
    setCustomerErrors((prev) => ({ ...prev, [name]: err }));
  };

  const nextStep = () => {
    setFormError("");
    if (newOrderStep === 1) {
      if (cart.length === 0) {
        setFormError("Please add at least one product to the order.");
        return;
      }
      setNewOrderStep(2);
    } else if (newOrderStep === 2) {
      const errors = {};
      if (!customerForm.phone.trim()) errors.phone = "Phone number is required.";
      if (!customerForm.name.trim()) errors.name = "Customer Name is required.";
      if (!customerForm.email.trim()) {
        errors.email = "Email address is required.";
      } else if (!/^[\w.-]+@[\w.-]+\.\w+$/.test(customerForm.email.trim())) {
        errors.email = "Invalid email address format.";
      } else if (!matchedCustomer) {
        // New customer: the email must not already belong to someone else
        const emailOwner = customers.find(
          (c) => c.email.toLowerCase() === customerForm.email.trim().toLowerCase()
        );
        if (emailOwner) {
          errors.email = `This email is already registered to another customer (${emailOwner.phone}). Use a different email.`;
        }
      }

      setCustomerErrors(errors);

      if (Object.keys(errors).length > 0) {
        setFormError("Please resolve the validation errors highlighted below.");
        return;
      }
      setNewOrderStep(3);
    }
  };

  const prevStep = () => {
    setFormError("");
    setNewOrderStep((prev) => Math.max(1, prev - 1));
  };

  const handleAddToCart = () => {
    setFormError("");
    if (!tempProductId) {
      setFormError("Please select a product.");
      return;
    }

    const qty = parseInt(tempQuantity, 10);
    if (isNaN(qty) || qty <= 0) {
      setFormError("Quantity must be a positive integer.");
      return;
    }

    const product = products.find((p) => p.id === parseInt(tempProductId, 10));
    if (!product) {
      setFormError("Product not found.");
      return;
    }

    const existingCartItem = cart.find((item) => item.product_id === product.id);
    const existingQty = existingCartItem ? existingCartItem.quantity : 0;
    const totalRequestQty = existingQty + qty;

    if (product.quantity_in_stock < totalRequestQty) {
      setFormError(
        `Insufficient stock for "${product.name}". In Stock: ${product.quantity_in_stock}, Cart/Requested: ${totalRequestQty}.`
      );
      return;
    }

    if (existingCartItem) {
      setCart(
        cart.map((item) =>
          item.product_id === product.id ? { ...item, quantity: totalRequestQty } : item
        )
      );
    } else {
      setCart([...cart, { product_id: product.id, quantity: qty, product }]);
    }

    setTempProductId("");
    setTempQuantity("1");
  };

  const handleRemoveFromCart = (productId) => {
    setCart(cart.filter((item) => item.product_id !== productId));
  };

  const calculateCartTotal = () => {
    return cart.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0);
  };

  const handleSubmitOrder = async () => {
    setFormError("");
    const orderItemsPayload = cart.map((item) => ({
      product_id: item.product_id,
      quantity: item.quantity,
    }));

    try {
      let finalCustomerId;

      // Use matched customer, or register new inline if no match exists
      if (matchedCustomer) {
        finalCustomerId = matchedCustomer.id;
      } else {
        const custResponse = await api.post("/api/customers", {
          name: customerForm.name.trim(),
          email: customerForm.email.trim(),
          phone: customerForm.phone.trim(),
          address: customerForm.address.trim() || "No Address Provided"
        });
        
        setCustomers((prev) => [...prev, custResponse.data]);
        finalCustomerId = custResponse.data.id;
      }

      const response = await api.post("/api/orders", {
        customer_id: parseInt(finalCustomerId, 10),
        items: orderItemsPayload,
      });

      setOrders([response.data, ...orders]);
      
      const updatedProducts = products.map((prod) => {
        const cartItem = cart.find((c) => c.product_id === prod.id);
        if (cartItem) {
          return { ...prod, quantity_in_stock: prod.quantity_in_stock - cartItem.quantity };
        }
        return prod;
      });
      setProducts(updatedProducts);

      setIsCreateModalOpen(false);
      triggerNotification("success", `Order #${response.data.id} placed successfully.`);
    } catch (err) {
      console.error(err);
      setFormError(parseErrorDetail(err));
    }
  };

  const handleCancelOrder = async (orderId) => {
    if (!window.confirm(`Are you sure you want to cancel Order #${orderId}?`)) return;

    try {
      await api.delete(`/api/orders/${orderId}`);
      await fetchInitialData();
      triggerNotification("success", `Order #${orderId} cancelled and deleted. Stock restored.`);
    } catch (err) {
      console.error(err);
      triggerNotification("error", parseErrorDetail(err));
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Notifications */}
      {notification && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center space-x-3 px-5 py-3.5 rounded-xl border shadow-2xl transition-all duration-300 animate-bounce ${
            notification.type === "success"
              ? "bg-emerald-950/95 border-emerald-500 text-emerald-200 shadow-emerald-950/50"
              : "bg-red-950/95 border-red-500 text-red-200 shadow-red-950/50"
          }`}
        >
          {notification.type === "success" ? <CheckCircle className="h-5 w-5 text-emerald-400 shrink-0" /> : <AlertCircle className="h-5 w-5 text-red-400 shrink-0" />}
          <span className="text-sm font-bold">{notification.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold text-white">Order Registry</h2>
          <p className="text-gray-400 text-sm mt-1">Create sales orders, track client invoices, and handle cancellations</p>
        </div>
        <button
          onClick={handleOpenCreateOrder}
          className="flex items-center justify-center space-x-2 px-5 py-3 bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-700 hover:to-cyan-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-600/10 hover:shadow-indigo-600/20 transition-all duration-200 glow-indigo"
        >
          <Plus className="h-5 w-5" />
          <span>New Sales Order</span>
        </button>
      </div>

      {/* Display states */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-4">
          <RefreshCw className="h-8 w-8 text-indigo-500 animate-spin" />
          <p className="text-gray-400 font-medium animate-pulse">Loading transaction logs...</p>
        </div>
      ) : error ? (
        <div className="text-center py-20 glass-panel rounded-2xl border border-gray-800">
          <AlertCircle className="h-10 w-10 text-red-400 mx-auto mb-4" />
          <p className="text-gray-300 font-semibold">{error}</p>
          <button
            onClick={fetchInitialData}
            className="mt-4 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-xl text-sm transition"
          >
            Retry
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="text-center py-20 glass-panel rounded-2xl border border-gray-800">
          <ShoppingBag className="h-12 w-12 text-gray-600 mx-auto mb-4" />
          <p className="text-gray-400 text-lg font-medium">No orders recorded</p>
          <p className="text-gray-600 text-sm mt-1">Create a new sales order to register client transactions.</p>
        </div>
      ) : (
        <div className="glass-panel rounded-2xl border border-gray-800/80 bg-gray-900/5 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-800 bg-gray-950/20 text-gray-400 text-xs tracking-wider uppercase font-semibold">
                  <th className="py-4 px-6">Order ID</th>
                  <th className="py-4 px-6">Customer</th>
                  <th className="py-4 px-6">Date</th>
                  <th className="py-4 px-6">Items Count</th>
                  <th className="py-4 px-6">Status</th>
                  <th className="py-4 px-6">Total Amount</th>
                  <th className="py-4 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-880/40 text-sm">
                {orders.map((order) => {
                  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
                  const formattedDate = new Date(order.created_at).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  });

                  // Check if order is active and can be cancelled
                  const canCancel = order.status === "active";

                  return (
                    <tr 
                      key={order.id} 
                      onClick={() => handleOpenInvoice(order)}
                      className="hover:bg-gray-800/20 cursor-pointer transition duration-150"
                    >
                      <td className="py-4 px-6 font-semibold text-white">#{order.id}</td>
                      <td className="py-4 px-6">
                        <div className="font-semibold text-gray-200">{order.customer?.name || "Deleted Customer"}</div>
                        <div className="text-xs text-gray-500">{order.customer?.email || "N/A"}</div>
                      </td>
                      <td className="py-4 px-6 text-gray-400 text-xs">{formattedDate}</td>
                      <td className="py-4 px-6 text-gray-300">
                        <div className="font-bold">{itemCount} {itemCount === 1 ? "item" : "items"}</div>
                        <div 
                          className="text-[11px] text-gray-500 mt-0.5 max-w-[200px] truncate"
                          title={order.items.map(i => `${i.product ? (i.product.is_deleted ? `[Deleted] ${i.product.name}` : i.product.name) : "Deleted Product"} x${i.quantity}`).join(", ")}
                        >
                          {order.items.map(i => `${i.product ? (i.product.is_deleted ? `[Deleted] ${i.product.name}` : i.product.name) : "Deleted Product"} x${i.quantity}`).join(", ")}
                        </div>
                      </td>
                      <td className="py-4 px-6">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          order.status === "settled"
                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                            : order.status === "active"
                            ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                            : "bg-red-500/10 text-red-400 border border-red-500/20"
                        }`}>
                          {order.status}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-indigo-400 font-bold">${Number(order.total_amount).toFixed(2)}</td>
                      <td className="py-4 px-6 text-right space-x-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenInvoice(order);
                          }}
                          className="p-2 text-indigo-400 hover:text-indigo-350 hover:bg-indigo-500/10 rounded-lg transition duration-200"
                          title="View Invoice"
                        >
                          <Eye className="h-4.5 w-4.5" />
                        </button>
                        {canCancel ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCancelOrder(order.id);
                            }}
                            className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition duration-200"
                            title="Cancel Order"
                          >
                            <Trash2 className="h-4.5 w-4.5" />
                          </button>
                        ) : (
                          <button
                            disabled
                            onClick={(e) => e.stopPropagation()}
                            className="p-2 text-gray-650 cursor-not-allowed opacity-30 rounded-lg"
                            title="Order cannot be cancelled after 1 week (expired)"
                          >
                            <Trash2 className="h-4.5 w-4.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Invoice Details Modal */}
      <Modal isOpen={isInvoiceModalOpen} onClose={() => setIsInvoiceModalOpen(false)} title={`Invoice details: Order #${selectedOrder?.id}`}>
        {selectedOrder && (
          <div className="space-y-6">
            {/* Customer Details section */}
            <div className="p-4 bg-gray-950/40 border border-gray-850 rounded-xl flex items-start space-x-4">
              <div className="p-2.5 bg-indigo-500/10 rounded-xl text-indigo-400 border border-indigo-500/20">
                <User className="h-6 w-6" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                <div>
                  <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wide">Client Billing</h4>
                  <div className="text-sm font-bold text-white mt-0.5">{selectedOrder.customer?.name || "Deleted Customer"}</div>
                  <div className="text-xs text-gray-400 font-mono">{selectedOrder.customer?.email || "N/A"}</div>
                  <div className="text-xs text-gray-455 mt-1 leading-relaxed">{selectedOrder.customer?.address || "N/A"}</div>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wide">Invoice Metadata</h4>
                  <div className="text-xs text-gray-300">Phone: {selectedOrder.customer?.phone || "N/A"}</div>
                  <div className="text-xs text-indigo-400 mt-0.5 font-semibold">Loyalty points: {selectedOrder.customer ? selectedOrder.customer.points : 0}</div>
                  <div className="mt-2">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      selectedOrder.status === "settled"
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : selectedOrder.status === "active"
                        ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                        : "bg-red-500/10 text-red-400 border border-red-500/20"
                    }`}>
                      {selectedOrder.status}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Items table */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Ordered Products</h4>
              <div className="border border-gray-800 rounded-xl bg-gray-950/20 overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-800 bg-gray-900/40 text-gray-500 uppercase font-semibold">
                      <th className="py-3 px-4">Item description</th>
                      <th className="py-3 px-4 text-center">Qty</th>
                      <th className="py-3 px-4 text-right">Unit Price</th>
                      <th className="py-3 px-4 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-850 text-gray-300">
                    {selectedOrder.items.map((item) => {
                      const itemSubtotal = Number(item.price_at_order) * item.quantity;
                      return (
                        <tr key={item.id} className="hover:bg-gray-800/10">
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-white">
                              {item.product ? (item.product.is_deleted ? `[Deleted] ${item.product.name}` : item.product.name) : "Deleted Product"}
                            </div>
                            <div className="text-xs font-mono text-gray-500">SKU: {item.product?.sku || "N/A"}</div>
                          </td>
                          <td className="py-3.5 px-4 text-center font-bold text-gray-200">{item.quantity}</td>
                          <td className="py-3.5 px-4 text-right font-mono">${Number(item.price_at_order).toFixed(2)}</td>
                          <td className="py-3.5 px-4 text-right font-bold text-indigo-400 font-mono">${itemSubtotal.toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Total */}
            <div className="flex justify-between items-center p-4 bg-indigo-600/10 border border-indigo-500/25 rounded-xl">
              <span className="text-sm font-bold text-gray-300 uppercase tracking-wider">Grand Total Amount</span>
              <span className="text-2xl font-extrabold text-indigo-400 font-mono">${Number(selectedOrder.total_amount).toFixed(2)}</span>
            </div>

            <div className="pt-2 border-t border-gray-800 flex justify-end">
              <button
                onClick={() => setIsInvoiceModalOpen(false)}
                className="px-6 py-2.5 bg-gray-900 hover:bg-gray-800 border border-gray-800 text-white rounded-xl text-sm font-semibold transition"
              >
                Close Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Order Modal (Wizard) */}
      <Modal isOpen={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} title="New Sales Order Setup">
        <div className="space-y-6">
          {/* Stepper Headers */}
          <div className="flex items-center justify-between border-b border-gray-850 pb-4">
            {[1, 2, 3].map((step) => (
              <div key={step} className="flex items-center space-x-2">
                <span
                  className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300 ${
                    newOrderStep === step
                      ? "bg-indigo-600 text-white shadow-lg glow-indigo"
                      : newOrderStep > step
                      ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                      : "bg-gray-900 text-gray-500 border border-gray-800"
                  }`}
                >
                  {step}
                </span>
                <span
                  className={`text-xs font-semibold tracking-wide uppercase ${
                    newOrderStep === step ? "text-indigo-400 font-bold" : "text-gray-500"
                  }`}
                >
                  {step === 1 ? "Items Cart" : step === 2 ? "Customer" : "Confirm"}
                </span>
                {step < 3 && <ChevronRight className="h-4 w-4 text-gray-700" />}
              </div>
            ))}
          </div>

          {/* Form Error Banner */}
          {formError && (
            <div className="flex items-center space-x-2 p-3.5 bg-red-950/80 border border-red-500/50 text-red-200 rounded-xl text-sm animate-shake shadow-lg shadow-red-950/20">
              <AlertCircle className="h-5 w-5 text-red-400 shrink-0" />
              <span className="font-semibold">{formError}</span>
            </div>
          )}

          {/* Step 2: Customer form (existing customers are matched by phone number) */}
          {newOrderStep === 2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Phone Number</label>
                <input
                  type="text"
                  name="phone"
                  placeholder="Type client phone number (autodetects existing accounts)..."
                  value={customerForm.phone}
                  onChange={handlePhoneChange}
                  className={`w-full bg-gray-900 border focus:border-indigo-500 rounded-xl px-4 py-3 text-white placeholder-gray-600 outline-none text-sm transition font-mono ${
                    customerErrors.phone ? "border-red-500/80 focus:border-red-500" : "border-gray-800"
                  }`}
                />
                {customerErrors.phone && <p className="text-red-400 text-xs mt-1">{customerErrors.phone}</p>}
              </div>

              {matchedCustomer && (
                <div className="flex items-center space-x-2 p-3 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 rounded-xl text-xs font-semibold">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>Existing customer profile found. Details auto-populated!</span>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Customer Full Name</label>
                <input
                  type="text"
                  name="name"
                  placeholder="Full name"
                  value={customerForm.name}
                  onChange={handleCustomerFieldChange}
                  disabled={!!matchedCustomer}
                  className={`w-full bg-gray-900 border focus:border-indigo-500 rounded-xl px-4 py-2.5 text-white placeholder-gray-600 outline-none text-sm transition ${
                    matchedCustomer ? "opacity-60 cursor-not-allowed bg-gray-955 border-gray-850" :
                    customerErrors.name ? "border-red-500/80 focus:border-red-500" : "border-gray-800"
                  }`}
                />
                {customerErrors.name && <p className="text-red-400 text-xs mt-1">{customerErrors.name}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Email Address</label>
                <input
                  type="email"
                  name="email"
                  placeholder="Email address"
                  value={customerForm.email}
                  onChange={handleCustomerFieldChange}
                  disabled={!!matchedCustomer}
                  className={`w-full bg-gray-900 border focus:border-indigo-500 rounded-xl px-4 py-2.5 text-white placeholder-gray-600 outline-none text-sm transition font-mono ${
                    matchedCustomer ? "opacity-60 cursor-not-allowed bg-gray-955 border-gray-850" :
                    customerErrors.email ? "border-red-500/80 focus:border-red-500" : "border-gray-800"
                  }`}
                />
                {customerErrors.email && <p className="text-red-400 text-xs mt-1">{customerErrors.email}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Delivery/Billing Address</label>
                <textarea
                  name="address"
                  placeholder="Delivery address"
                  value={customerForm.address}
                  onChange={handleCustomerFieldChange}
                  disabled={!!matchedCustomer}
                  rows="2"
                  className={`w-full bg-gray-900 border border-indigo-500 rounded-xl px-4 py-2 text-white placeholder-gray-600 outline-none text-sm transition resize-none ${
                    matchedCustomer ? "opacity-60 cursor-not-allowed bg-gray-955 border-gray-850" : "border-gray-800"
                  }`}
                />
              </div>
            </div>
          )}

          {/* Step 1: Configure Cart Items */}
          {newOrderStep === 1 && (
            <div className="space-y-6">
              {/* Product selector panel */}
              <div className="p-4 bg-gray-950/40 border border-gray-850 rounded-xl space-y-4">
                <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Select & Add Product</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <select
                      value={tempProductId}
                      onChange={(e) => {
                        setTempProductId(e.target.value);
                        setFormError("");
                      }}
                      className="w-full bg-gray-900 border border-gray-800 focus:border-indigo-500 rounded-xl px-4 py-2.5 text-white outline-none text-xs transition"
                    >
                      <option value="">-- Choose Product --</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id} disabled={p.quantity_in_stock <= 0}>
                          {p.name} - ${Number(p.price).toFixed(2)} ({p.quantity_in_stock} in stock)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <input
                      type="number"
                      min="1"
                      placeholder="Qty"
                      value={tempQuantity}
                      onChange={(e) => {
                        setTempQuantity(e.target.value);
                        setFormError("");
                      }}
                      className="w-full bg-gray-900 border border-gray-800 focus:border-indigo-500 rounded-xl px-4 py-2.5 text-white outline-none text-xs transition"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAddToCart}
                  className="w-full flex items-center justify-center space-x-2 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition"
                >
                  <ShoppingCart className="h-4 w-4" />
                  <span>Add to Order Cart</span>
                </button>
              </div>

              {/* Cart List */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Order items in cart ({cart.length})</h4>
                {cart.length === 0 ? (
                  <div className="text-center py-8 border border-dashed border-gray-800 rounded-xl text-gray-500 text-xs">
                    Cart is empty. Add products above.
                  </div>
                ) : (
                  <div className="border border-gray-800 rounded-xl overflow-hidden divide-y divide-gray-850">
                    {cart.map((item) => (
                      <div key={item.product_id} className="flex items-center justify-between p-3.5 bg-gray-900/10 text-xs">
                        <div>
                          <div className="font-bold text-white">{item.product.name}</div>
                          <div className="text-gray-500 font-mono uppercase mt-0.5">SKU: {item.product.sku}</div>
                        </div>
                        <div className="flex items-center space-x-4">
                          <div className="text-right">
                            <div className="text-gray-300">
                              <span className="font-bold">{item.quantity}</span> x ${Number(item.product.price).toFixed(2)}
                            </div>
                            <div className="font-bold text-indigo-400 mt-0.5">
                              ${(item.quantity * Number(item.product.price)).toFixed(2)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveFromCart(item.product_id)}
                            className="p-1 text-red-400 hover:bg-red-500/10 rounded transition"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Cart Running Total */}
              {cart.length > 0 && (
                <div className="flex justify-between items-center p-3.5 bg-gray-950/40 border border-gray-850 rounded-xl text-xs">
                  <span className="font-bold text-gray-400 uppercase tracking-wide">Running Order Total</span>
                  <span className="font-extrabold text-white text-sm font-mono">${calculateCartTotal().toFixed(2)}</span>
                </div>
              )}
            </div>
          )}

          {/* Step 3: Confirmation Summary */}
          {newOrderStep === 3 && (
            <div className="space-y-6">
              <div className="p-4 bg-gray-950/40 border border-gray-850 rounded-xl text-xs space-y-3">
                <h4 className="font-bold text-gray-400 uppercase tracking-wide">
                  Billing Client Details {matchedCustomer ? "(Existing Client Profile)" : "(New Customer Profile)"}
                </h4>
                <div className="text-white">
                  <p className="font-bold text-sm">{customerForm.name}</p>
                  <p className="text-gray-400 mt-0.5 font-mono">{customerForm.email}</p>
                  <p className="text-gray-400 mt-0.5">Phone: {customerForm.phone}</p>
                  <p className="text-gray-450 mt-1">Billing Address: {customerForm.address}</p>
                  {matchedCustomer ? (
                    <p className="text-indigo-400 mt-1 font-semibold">Loyalty points: {matchedCustomer.points}</p>
                  ) : (
                    <p className="text-indigo-400 mt-1 font-semibold">Loyalty points: 0 (Accumulates upon creation)</p>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Purchase Checklist</h4>
                <div className="border border-gray-850 rounded-xl divide-y divide-gray-850 text-xs">
                  {cart.map((item) => (
                    <div key={item.product_id} className="flex justify-between p-3">
                      <span className="text-gray-300">
                        {item.product.name} <span className="text-gray-500 font-bold">x {item.quantity}</span>
                      </span>
                      <span className="font-bold text-white font-mono">
                        ${(item.quantity * Number(item.product.price)).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-between items-center p-4 bg-emerald-600/10 border border-emerald-500/25 rounded-xl">
                <span className="text-xs font-bold text-gray-300 uppercase tracking-wide">Order Grand Total</span>
                <span className="text-xl font-extrabold text-emerald-400 font-mono">${calculateCartTotal().toFixed(2)}</span>
              </div>
            </div>
          )}

          {/* Stepper Footer Controls */}
          <div className="flex space-x-3 pt-4 border-t border-gray-850">
            {newOrderStep > 1 && (
              <button
                type="button"
                onClick={prevStep}
                className="flex-1 py-3 bg-gray-900 hover:bg-gray-800 border border-gray-800 text-gray-400 hover:text-white rounded-xl text-sm font-semibold transition"
              >
                Back
              </button>
            )}
            
            {newOrderStep < 3 ? (
              <button
                type="button"
                onClick={nextStep}
                className="flex-1 py-3 bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-700 hover:to-cyan-600 text-white rounded-xl text-sm font-bold shadow-lg transition duration-200"
              >
                Continue
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmitOrder}
                className="flex-1 py-3 bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-700 hover:to-teal-600 text-white rounded-xl text-sm font-bold shadow-lg transition duration-200"
              >
                Confirm & Place Order
              </button>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
