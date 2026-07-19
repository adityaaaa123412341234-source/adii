const express = require('express');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'adyweb_secret_key_2026_xyz';
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'adyweb.db');

// --- Middleware ---
// Helmet for secure HTTP headers (adjusted to allow Google Fonts, FontAwesome, wa.me, etc. in CSP)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        connectSrc: ["'self'", "https://*"],
        imgSrc: ["'self'", "data:", "https://*"],
        frameSrc: ["'self'", "https://*"],
      },
    },
  })
);

app.use(cors());
app.use(express.json());

// Redirect HTTP to HTTPS in production
app.use((req, res, next) => {
  if (
    process.env.NODE_ENV === 'production' &&
    req.headers['x-forwarded-proto'] !== 'https'
  ) {
    return res.redirect(`https://${req.headers.host}${req.url}`);
  }
  next();
});

// Serve frontend static files
app.use(express.static(__dirname));

// --- Database Setup ---
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
  } else {
    console.log('Connected to SQLite database at:', DB_PATH);
    initializeTables();
  }
});

// Promise wrapper for database queries
const dbRun = (query, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(query, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
};

const dbAll = (query, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(query, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

const dbGet = (query, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(query, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

// Initialize DB tables
async function initializeTables() {
  try {
    // Users table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        first_name TEXT,
        last_name TEXT,
        role TEXT NOT NULL DEFAULT 'customer',
        phone TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Projects table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        client_name TEXT NOT NULL,
        plan TEXT NOT NULL,
        status TEXT NOT NULL,
        amount INTEGER NOT NULL,
        date DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Inquiries table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS inquiries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        notes TEXT,
        date DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Support tickets table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        client_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        notes TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Open',
        date DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )
    `);

    // Activity log table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS activities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        text TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT 'blue',
        date DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Seed default admin user if not exists
    const adminEmail = 'admin@adyweb.com';
    const adminExists = await dbGet('SELECT * FROM users WHERE email = ?', [adminEmail]);
    if (!adminExists) {
      const hashedAdminPassword = await bcrypt.hash('adyweb2026', 10);
      await dbRun(
        'INSERT INTO users (email, password, first_name, last_name, role, phone) VALUES (?, ?, ?, ?, ?, ?)',
        [adminEmail, hashedAdminPassword, 'Founder', 'Adyweb', 'owner', '+91 88969 84747']
      );
      console.log('Seeded default admin user');
    }
  } catch (error) {
    console.error('Error initializing tables:', error);
  }
}

// --- JWT Auth Middleware ---
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
};

const requireRole = (role) => {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      return res.status(403).json({ error: 'Access denied. Privileged role required.' });
    }
    next();
  };
};

// Helper to log activities
async function logActivity(text, color = 'blue') {
  try {
    await dbRun('INSERT INTO activities (text, color) VALUES (?, ?)', [text, color]);
  } catch (err) {
    console.error('Activity logging failed:', err);
  }
}

// --- API ROUTES ---

// 1. Auth: Register ("Inscription")
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, firstName, lastName, phone } = req.body;

    if (!email || !password || !firstName || !lastName) {
      return res.status(400).json({ error: 'Missing required registration details' });
    }

    // Check if user exists
    const existing = await dbGet('SELECT * FROM users WHERE email = ?', [email]);
    if (existing) {
      return res.status(400).json({ error: 'An account with this email already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Save user
    const result = await dbRun(
      'INSERT INTO users (email, password, first_name, last_name, role, phone) VALUES (?, ?, ?, ?, ?, ?)',
      [email, hashedPassword, firstName, lastName, 'customer', phone || '']
    );

    const userId = result.lastID;
    const token = jwt.sign({ id: userId, email, role: 'customer' }, JWT_SECRET, { expiresIn: '7d' });

    await logActivity(`New customer registered: ${firstName} ${lastName}`, 'green');

    res.status(201).json({
      token,
      user: { id: userId, email, firstName, lastName, role: 'customer', phone }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Database registration failed' });
  }
});

// 2. Auth: Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    const user = await dbGet('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      return res.status(400).json({ error: 'User account not found' });
    }

    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return res.status(400).json({ error: 'Invalid password' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        role: user.role,
        phone: user.phone
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal login check failed' });
  }
});

// 3. Auth: Get current profile details
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await dbGet('SELECT id, email, first_name, last_name, role, phone FROM users WHERE id = ?', [req.user.id]);
    if (!user) return res.status(404).json({ error: 'User profile not found' });
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Database fetch error' });
  }
});

// 4. Projects: Read list
app.get('/api/projects', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'owner') {
      const projects = await dbAll('SELECT * FROM projects ORDER BY date DESC');
      return res.json(projects);
    } else {
      // Customer: Get projects matching the user's name
      const user = await dbGet('SELECT first_name, last_name FROM users WHERE id = ?', [req.user.id]);
      if (!user) return res.json([]);
      
      const clientName = `${user.first_name} ${user.last_name}`;
      const projects = await dbAll('SELECT * FROM projects WHERE client_name = ? ORDER BY date DESC', [clientName]);
      res.json(projects);
    }
  } catch (error) {
    res.status(500).json({ error: 'Database project query failed' });
  }
});

// 5. Projects: Create (Admin only)
app.post('/api/projects', authenticateToken, requireRole('owner'), async (req, res) => {
  try {
    const { client, plan, status, amount } = req.body;
    if (!client || !plan || !status || !amount) {
      return res.status(400).json({ error: 'Missing project data details' });
    }

    await dbRun(
      'INSERT INTO projects (client_name, plan, status, amount) VALUES (?, ?, ?, ?)',
      [client, plan, status, parseInt(amount)]
    );
    await logActivity(`Project logged for ${client} (${plan})`, 'blue');

    res.status(201).json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Project logging failed' });
  }
});

// 6. Projects: Delete (Admin only)
app.delete('/api/projects/:id', authenticateToken, requireRole('owner'), async (req, res) => {
  try {
    const project = await dbGet('SELECT client_name FROM projects WHERE id = ?', [req.params.id]);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    await dbRun('DELETE FROM projects WHERE id = ?', [req.params.id]);
    await logActivity(`Deleted project for ${project.client_name}`, 'red');

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete project' });
  }
});

// 7. Inquiries: Read list (Admin only)
app.get('/api/inquiries', authenticateToken, requireRole('owner'), async (req, res) => {
  try {
    const inquiries = await dbAll('SELECT * FROM inquiries ORDER BY date DESC');
    res.json(inquiries);
  } catch (error) {
    res.status(500).json({ error: 'Inquiry fetching failed' });
  }
});

// 8. Inquiries: Create (Public or Admin)
app.post('/api/inquiries', async (req, res) => {
  try {
    const { name, phone, notes } = req.body;
    if (!name || !phone) {
      return res.status(400).json({ error: 'Name and phone required' });
    }

    await dbRun('INSERT INTO inquiries (name, phone, notes) VALUES (?, ?, ?)', [name, phone, notes || '']);
    await logActivity(`New lead inquiry logged: ${name}`, 'green');

    res.status(201).json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Inquiry logging failed' });
  }
});

// 9. Inquiries: Delete (Admin only)
app.delete('/api/inquiries/:id', authenticateToken, requireRole('owner'), async (req, res) => {
  try {
    const inquiry = await dbGet('SELECT name FROM inquiries WHERE id = ?', [req.params.id]);
    if (!inquiry) return res.status(404).json({ error: 'Inquiry not found' });

    await dbRun('DELETE FROM inquiries WHERE id = ?', [req.params.id]);
    await logActivity(`Deleted inquiry from ${inquiry.name}`, 'red');

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete inquiry' });
  }
});

// 10. Tickets: Read list
app.get('/api/tickets', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'owner') {
      const tickets = await dbAll('SELECT * FROM tickets ORDER BY date DESC');
      res.json(tickets);
    } else {
      const tickets = await dbAll('SELECT * FROM tickets WHERE user_id = ? ORDER BY date DESC', [req.user.id]);
      res.json(tickets);
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to query support tickets' });
  }
});

// 11. Tickets: Create (Authenticated Client or Admin)
app.post('/api/tickets', authenticateToken, async (req, res) => {
  try {
    const { clientName, phone, notes } = req.body;
    if (!clientName || !phone || !notes) {
      return res.status(400).json({ error: 'Missing ticket inputs' });
    }

    await dbRun(
      'INSERT INTO tickets (user_id, client_name, phone, notes, status) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, clientName, phone, notes, 'Open']
    );
    await logActivity(`Support ticket logged by client: ${clientName}`, 'purple');

    res.status(201).json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Ticket submission failed' });
  }
});

// 12. Activity log: Read list (Admin only)
app.get('/api/activity', authenticateToken, requireRole('owner'), async (req, res) => {
  try {
    const activities = await dbAll('SELECT * FROM activities ORDER BY date DESC LIMIT 20');
    res.json(activities);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load activity logs' });
  }
});

// 13. Settings: Update Profile
app.post('/api/profile', authenticateToken, async (req, res) => {
  try {
    const { name, email, phone } = req.body;
    if (!name || !email) {
      return res.status(400).json({ error: 'Name and email are required' });
    }

    // Split name back to first and last
    const nameParts = name.trim().split(/\s+/);
    const firstName = nameParts[0] || '';
    const lastName = nameParts.slice(1).join(' ') || '';

    await dbRun(
      'UPDATE users SET first_name = ?, last_name = ?, email = ?, phone = ? WHERE id = ?',
      [firstName, lastName, email, phone || '', req.user.id]
    );

    res.json({ success: true, user: { id: req.user.id, email, firstName, lastName, role: req.user.role, phone } });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// 14. Settings: Change Password
app.post('/api/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }

    const user = await dbGet('SELECT password FROM users WHERE id = ?', [req.user.id]);
    if (!user) return res.status(404).json({ error: 'User profile not found' });

    const passwordMatch = await bcrypt.compare(currentPassword, user.password);
    if (!passwordMatch) {
      return res.status(400).json({ error: 'Current password incorrect' });
    }

    if (newPassword.length < 4) {
      return res.status(400).json({ error: 'New password must be at least 4 characters long' });
    }

    const hashedNewPassword = await bcrypt.hash(newPassword, 10);
    await dbRun('UPDATE users SET password = ? WHERE id = ?', [hashedNewPassword, req.user.id]);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

// --- Catch-All for client routing ---
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// --- Start Server ---
app.listen(PORT, () => {
  console.log(`Server is running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});
