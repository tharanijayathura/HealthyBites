import 'dotenv/config';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import Meal from '../src/models/Meal.js';
import Order from '../src/models/Order.js';
import Setting from '../src/models/Setting.js';
import User from '../src/models/User.js';
import Admin from '../src/models/Admin.js';
import { colomboTodayISO, validateDeliveryDate } from '../src/utils/dates.js';

async function run() {
  console.log('====================================================');
  console.log('   HEALY BITE FULL FEATURE VERIFICATION & REAL ORDER');
  console.log('====================================================');

  console.log('\n[1] Connecting to MongoDB...');
  await mongoose.connect(process.env.MONGO_URI);
  console.log('✓ Connected to MongoDB Atlas successfully.');

  // Start HTTP server on random available port
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}/api`;
  console.log(`✓ Express test server listening on http://localhost:${port}`);

  try {
    // ------------------------------------------------------------------------
    // Feature 1: Health Check
    // ------------------------------------------------------------------------
    console.log('\n[2] Testing Health Endpoint (GET /api/health)...');
    const healthRes = await fetch(`${baseUrl}/health`);
    const healthData = await healthRes.json();
    console.log('Response:', healthData);
    if (!healthData.ok || healthData.database !== 'connected') {
      throw new Error('Health check failed: ' + JSON.stringify(healthData));
    }
    console.log('✓ Health check passed: Service is healthy and database is connected.');

    // ------------------------------------------------------------------------
    // Feature 2: Settings
    // ------------------------------------------------------------------------
    console.log('\n[3] Testing Settings Endpoint (GET /api/settings)...');
    const settingsRes = await fetch(`${baseUrl}/settings`);
    const settingsData = await settingsRes.json();
    console.log('Business Settings:', {
      businessName: settingsData.businessName,
      phone: settingsData.phone,
      whatsappNumber: settingsData.whatsappNumber,
      deliveryFee: settingsData.deliveryFee,
      deliveryAreas: settingsData.deliveryAreas,
      cutoffTime: settingsData.cutoffTime
    });
    if (!settingsData.businessName || settingsData.deliveryFee === undefined) {
      throw new Error('Settings check failed: ' + JSON.stringify(settingsData));
    }
    console.log('✓ Business settings verified.');

    // ------------------------------------------------------------------------
    // Feature 3: Meals & Rotating 7-Day Menu
    // ------------------------------------------------------------------------
    console.log('\n[4] Testing Meals Catalog (GET /api/meals)...');
    const allMealsRes = await fetch(`${baseUrl}/meals`);
    const allMeals = await allMealsRes.json();
    console.log(`✓ Fetched ${allMeals.length} total active meals.`);

    console.log('\nTesting Tuesday Filtered Menu (GET /api/meals?day=Tuesday)...');
    const tuesdayMealsRes = await fetch(`${baseUrl}/meals?day=Tuesday`);
    const tuesdayMeals = await tuesdayMealsRes.json();
    console.log(`✓ Fetched ${tuesdayMeals.length} meals available on Tuesday:`);
    tuesdayMeals.forEach(m => {
      console.log(`   - "${m.name}" | Rs. ${m.price} | Macros: ${m.calories} kcal, ${m.protein}g protein, ${m.carbs}g carbs, ${m.fat}g fat`);
    });

    if (tuesdayMeals.length < 2) {
      throw new Error('Need at least 2 meals available for Tuesday, found: ' + tuesdayMeals.length);
    }

    // Feature 4: Meal Detail endpoint
    console.log('\n[5] Testing Meal Detail Endpoint (GET /api/meals/:id)...');
    const sampleMeal = tuesdayMeals[0];
    const mealDetailRes = await fetch(`${baseUrl}/meals/${sampleMeal._id}`);
    const mealDetail = await mealDetailRes.json();
    if (mealDetail.name !== sampleMeal.name) {
      throw new Error('Meal detail mismatch!');
    }
    console.log(`✓ Meal detail retrieved successfully for "${mealDetail.name}".`);

    // ------------------------------------------------------------------------
    // Feature 5: Customer Authentication (Register & Login & Session)
    // ------------------------------------------------------------------------
    console.log('\n[6] Testing Customer Authentication...');
    const testEmail = `test.athlete.${Date.now()}@example.com`;
    const testPassword = 'Password123!';
    const testCustomer = {
      name: 'Kasun Jayasundara',
      email: testEmail,
      password: testPassword,
      phone: '0771234567',
      whatsappNumber: '0771234567',
      address: 'No. 42, Galle Road, Rawathawatta, Moratuwa'
    };

    console.log(`Registering test customer: ${testEmail}...`);
    const registerRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testCustomer)
    });
    const registerData = await registerRes.json();
    if (!registerRes.ok) {
      throw new Error('Customer registration failed: ' + JSON.stringify(registerData));
    }
    console.log('✓ Registered customer successfully. User ID:', registerData.user.id);

    // Extract auth cookie
    const rawCookies = registerRes.headers.getSetCookie ? registerRes.headers.getSetCookie() : [registerRes.headers.get('set-cookie')];
    const userCookie = rawCookies.find(c => c && c.startsWith('hb_user='));
    const cookieHeader = userCookie ? userCookie.split(';')[0] : '';
    console.log('Auth cookie received:', cookieHeader ? 'hb_user=[present]' : 'None');

    console.log('Testing GET /api/auth/me...');
    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: cookieHeader }
    });
    const meData = await meRes.json();
    if (meData.user?.email !== testEmail) {
      throw new Error('Session verification failed: ' + JSON.stringify(meData));
    }
    console.log('✓ Customer profile session verified for:', meData.user.name);

    // ------------------------------------------------------------------------
    // Feature 6: REAL ORDER CREATION FOR TOMORROW (2 MEALS)
    // ------------------------------------------------------------------------
    const today = colomboTodayISO();
    console.log(`\n[7] Today in Colombo: ${today}`);
    
    // Tomorrow calculation
    const tomorrowDate = new Date(`${today}T00:00:00Z`);
    tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
    const tomorrowISO = tomorrowDate.toISOString().slice(0, 10);
    const tomorrowDayName = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][tomorrowDate.getUTCDay()];
    console.log(`Target Delivery Date: ${tomorrowISO} (${tomorrowDayName})`);

    // Verify date validation utility
    const isDateValid = validateDeliveryDate(tomorrowISO, tomorrowDayName);
    console.log(`Date validation check for ${tomorrowISO} (${tomorrowDayName}):`, isDateValid ? 'VALID' : 'INVALID');
    if (!isDateValid) {
      throw new Error(`Delivery date ${tomorrowISO} (${tomorrowDayName}) failed date validation.`);
    }

    // Select 2 meals available for tomorrow (Tuesday)
    const meal1 = tuesdayMeals[0];
    const meal2 = tuesdayMeals[1];
    console.log(`\nSelected 2 meals for tomorrow's order:`);
    console.log(` 1) ${meal1.name} (Rs. ${meal1.price}) - 1 portion`);
    console.log(` 2) ${meal2.name} (Rs. ${meal2.price}) - 1 portion`);

    const deliveryAddress = 'No. 42, Galle Road, Rawathawatta, Moratuwa';
    const orderPayload = {
      customer: {
        name: testCustomer.name,
        phone: testCustomer.phone,
        whatsappNumber: testCustomer.whatsappNumber,
        email: testCustomer.email,
        orderType: 'delivery',
        address: deliveryAddress,
        deliveryTime: 'Lunch Slot (11:30 AM – 1:30 PM)'
      },
      items: [
        {
          mealId: meal1._id,
          quantity: 1,
          deliveryDate: tomorrowISO
        },
        {
          mealId: meal2._id,
          quantity: 1,
          deliveryDate: tomorrowISO
        }
      ],
      notes: 'Please pack sauces separately. Deliver to security gate.'
    };

    console.log('\nSubmitting real order to POST /api/orders...');
    const orderRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader
      },
      body: JSON.stringify(orderPayload)
    });
    const orderResult = await orderRes.json();
    console.log('Order API response status:', orderRes.status);
    console.log('Order API response body:', orderResult);

    if (orderRes.status !== 201) {
      throw new Error('Order creation failed: ' + JSON.stringify(orderResult));
    }

    console.log('\n✓ REAL ORDER PLACED SUCCESSFULLY!');
    console.log('----------------------------------------------------');
    console.log('Order Reference Code:', orderResult.orderCode);
    console.log('Status:              ', orderResult.status);
    console.log('Subtotal:            Rs.', orderResult.subtotal);
    console.log('Delivery Fee:        Rs.', orderResult.deliveryFee);
    console.log('Total Payable:       Rs.', orderResult.total);
    console.log('WhatsApp Dispatch URL:', orderResult.whatsappUrl);
    console.log('----------------------------------------------------');

    // ------------------------------------------------------------------------
    // Feature 7: Verify Order in MongoDB Atlas
    // ------------------------------------------------------------------------
    console.log('\n[8] Verifying order persistence in MongoDB Atlas database...');
    const savedOrder = await Order.findOne({ code: orderResult.orderCode }).lean();
    if (!savedOrder) {
      throw new Error(`Order ${orderResult.orderCode} was not found in the database!`);
    }
    console.log('✓ Found order in MongoDB:');
    console.log({
      _id: savedOrder._id,
      code: savedOrder.code,
      user: savedOrder.user,
      customer: savedOrder.customer,
      items: savedOrder.items.map(i => ({ name: i.name, qty: i.quantity, price: i.price, deliveryDate: i.deliveryDate })),
      subtotal: savedOrder.subtotal,
      deliveryFee: savedOrder.deliveryFee,
      total: savedOrder.total,
      status: savedOrder.status,
      createdAt: savedOrder.createdAt
    });

    // ------------------------------------------------------------------------
    // Feature 8: Customer Past Orders View
    // ------------------------------------------------------------------------
    console.log('\n[9] Testing Customer Order History (GET /api/auth/my-orders)...');
    const myOrdersRes = await fetch(`${baseUrl}/auth/my-orders`, {
      headers: { Cookie: cookieHeader }
    });
    const myOrders = await myOrdersRes.json();
    console.log(`✓ Customer has ${myOrders.length} order(s) listed in their profile history.`);
    const matchingOrder = myOrders.find(o => o.code === orderResult.orderCode);
    if (!matchingOrder) {
      throw new Error('Order not found in customer order history!');
    }
    console.log(`✓ Order ${matchingOrder.code} correctly appears in customer history.`);

    // ------------------------------------------------------------------------
    // Feature 9: Admin Authentication & Management
    // ------------------------------------------------------------------------
    console.log('\n[10] Testing Admin Authentication & Control Center...');
    const adminEmail = process.env.ADMIN_EMAIL || 'healthyxxxbites@gmail.com';
    const adminPassword = process.env.ADMIN_PASSWORD || 'HealthyBitesChxthu';

    console.log(`Logging in as Admin (${adminEmail})...`);
    const adminLoginRes = await fetch(`${baseUrl}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword })
    });
    const adminLoginData = await adminLoginRes.json();
    if (!adminLoginRes.ok) {
      console.log('Admin login response:', adminLoginData);
      throw new Error('Admin login failed: ' + JSON.stringify(adminLoginData));
    }
    console.log('✓ Admin login successful for:', adminLoginData.email || adminLoginData.admin?.email);

    const rawAdminCookies = adminLoginRes.headers.getSetCookie ? adminLoginRes.headers.getSetCookie() : [adminLoginRes.headers.get('set-cookie')];
    const adminCookie = rawAdminCookies.find(c => c && c.startsWith('hb_admin='));
    const adminCookieHeader = adminCookie ? adminCookie.split(';')[0] : '';

    console.log('Fetching Admin Dashboard Stats (GET /api/admin/stats)...');
    const statsRes = await fetch(`${baseUrl}/admin/stats`, {
      headers: { Cookie: adminCookieHeader }
    });
    const statsData = await statsRes.json();
    console.log('✓ Admin Stats:', statsData);

    console.log('Fetching Admin Orders List (GET /api/admin/orders)...');
    const adminOrdersRes = await fetch(`${baseUrl}/admin/orders`, {
      headers: { Cookie: adminCookieHeader }
    });
    const adminOrdersData = await adminOrdersRes.json();
    const adminFoundOrder = (adminOrdersData.orders || adminOrdersData).find(o => o.code === orderResult.orderCode);
    if (!adminFoundOrder) {
      throw new Error('Newly created order not found in admin orders list!');
    }
    console.log(`✓ Order ${orderResult.orderCode} verified in Admin Control Center orders list.`);

    console.log('\nTesting Admin Order Status Update (PATCH /api/admin/orders/:id/status)...');
    const updateStatusRes = await fetch(`${baseUrl}/admin/orders/${savedOrder._id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookieHeader
      },
      body: JSON.stringify({ status: 'confirmed' })
    });
    const updatedStatusData = await updateStatusRes.json();
    console.log('Updated Status Response status field:', updatedStatusData.status);
    if (updatedStatusData.status !== 'confirmed') {
      throw new Error('Failed to update order status to confirmed.');
    }
    console.log(`✓ Order status updated to "confirmed" by admin.`);

    console.log('\n====================================================');
    console.log('   ALL FEATURES VERIFIED & REAL ORDER RECORDED!   ');
    console.log('====================================================\n');
  } finally {
    server.close();
    await mongoose.disconnect();
    console.log('Server and database disconnected cleanly.');
  }
}

run().catch(err => {
  console.error('\n❌ FATAL TEST ERROR:', err);
  process.exit(1);
});
