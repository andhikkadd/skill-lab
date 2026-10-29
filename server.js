import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import session from 'express-session';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8080;
const prisma = new PrismaClient({});

// ─── Startup Logging & Uncaught Exception Handlers ─────────
const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) throw new Error('DATABASE_URL is not set. Configure the PostgreSQL connection in .env.');
const maskedDbUrl = dbUrl.replace(/:([^:@]+)@/, ':******@');
console.log(`DATABASE_URL is configured: ${maskedDbUrl}`);

process.on('uncaughtException', (err) => {
  console.error('CRITICAL UNCAUGHT EXCEPTION:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('CRITICAL UNHANDLED REJECTION at:', promise, 'reason:', reason);
});

// ─── Request Logger Middleware ────────────────────────────
app.use((req, res, next) => {
  console.log(`[HTTP] ${req.method} ${req.path}`);
  res.on('finish', () => {
    console.log(`[HTTP] ${req.method} ${req.path} -> Status: ${res.statusCode}`);
  });
  next();
});

// ─── Health Check Endpoint (No DB / session dependencies) ──
app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

const distPath = path.join(__dirname, 'dist');

app.use(express.json({ limit: '5mb' }));
app.use(express.static(distPath));

// ─── Session middleware ───────────────────────────────────
app.use(session({
  secret: process.env.SESSION_SECRET || 'rasaji-dev-secret-2026',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: false, // Set to true in production with HTTPS
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  },
}));

// ─── Auth helper: attach user to request if logged in ────
function optionalAuth(req, _res, next) {
  // req.session.userId is set by login
  req.userId = req.session?.userId || null;
  next();
}
app.use(optionalAuth);

// ─── Admin Middleware ─────────────────────────────────────
async function requireAdmin(req, res, next) {
  if (!req.userId) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user || user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  } catch (err) {
    res.status(500).json({ error: 'Server error checking admin status' });
  }
}

// ─── Auth Endpoints ───────────────────────────────────────

// Register
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    
    // Trim and validate name
    const trimmedName = (name || '').trim();
    const nameRegex = /^[a-zA-Z\s.'-]+$/;
    const hasLetter = /[a-zA-Z]/;
    
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 50 || !hasLetter.test(trimmedName) || !nameRegex.test(trimmedName)) {
      return res.status(400).json({ error: "Nama harus berisi huruf dan minimal 2 karakter." });
    }

    // Validate email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return res.status(400).json({ error: "Format email tidak valid." });
    }

    // Validate password
    if (!password || password.length < 6) {
      return res.status(400).json({ error: "Password minimal 6 karakter." });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ error: "Email sudah terdaftar. Coba masuk." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { name: trimmedName, email, passwordHash, role: 'user' },
    });
    // Auto-login after register
    req.session.userId = user.id;
    res.status(201).json({
      id: user.id, name: user.name, email: user.email, role: user.role,
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registrasi gagal. Coba lagi.' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email dan password wajib diisi.' });
    }
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(404).json({ error: "Email belum terdaftar." });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "Password salah." });
    }
    req.session.userId = user.id;
    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatarUrl,
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: "Login belum berhasil. Coba lagi sebentar." });
  }
});

// Logout
app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ success: true });
  });
});

// Change Password
app.patch('/api/auth/change-password', async (req, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const { currentPassword, newPassword, confirmNewPassword } = req.body;

    if (!currentPassword) {
      return res.status(400).json({ error: "Password lama wajib diisi." });
    }
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: "Password baru minimal 6 karakter." });
    }
    if (newPassword !== confirmNewPassword) {
      return res.status(400).json({ error: "Konfirmasi password tidak sama." });
    }

    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) {
      return res.status(404).json({ error: "User tidak ditemukan." });
    }

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      return res.status(400).json({ error: "Password lama tidak sesuai." });
    }

    const samePassword = await bcrypt.compare(newPassword, user.passwordHash);
    if (samePassword) {
      return res.status(400).json({ error: "Password baru harus berbeda dengan password lama." });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: req.userId },
      data: { passwordHash },
    });

    res.json({ message: "Password berhasil diperbarui." });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Gagal memperbarui password.' });
  }
});

// Update Profile (Name)
app.patch('/api/auth/profile', async (req, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const { name, avatarUrl } = req.body;
    const updateData = {};

    if (name !== undefined) {
      const trimmedName = (name || '').trim();
      const nameRegex = /^[a-zA-Z\s.'-]+$/;
      const hasLetter = /[a-zA-Z]/;
      
      if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 50 || !hasLetter.test(trimmedName) || !nameRegex.test(trimmedName)) {
        return res.status(400).json({ error: "Nama harus berisi huruf dan minimal 2 karakter." });
      }
      updateData.name = trimmedName;
    }

    if (avatarUrl !== undefined) {
      updateData.avatarUrl = avatarUrl;
    }

    const updated = await prisma.user.update({
      where: { id: req.userId },
      data: updateData,
    });

    res.json({
      id: updated.id,
      name: updated.name,
      email: updated.email,
      role: updated.role,
      avatarUrl: updated.avatarUrl,
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Gagal memperbarui profil.' });
  }
});

// Get current user
app.get('/api/auth/me', async (req, res) => {
  if (!req.userId) {
    return res.json(null);
  }
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return res.json(null);
    // Also get user's liked and bookmarked recipe IDs
    const actions = await prisma.userAction.findMany({
      where: { userId: user.id },
      select: { recipeId: true, type: true },
    });
    const likedIds = actions.filter(a => a.type === 'like').map(a => a.recipeId);
    const bookmarkedIds = actions.filter(a => a.type === 'bookmark').map(a => a.recipeId);
    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatarUrl,
      createdAt: user.createdAt,
      likedIds,
      bookmarkedIds,
    });
  } catch (error) {
    console.error('Me error:', error);
    res.json(null);
  }
});

// ─── Helpers ──────────────────────────────────────────────
function parseJsonField(val) {
  if (!val) return [];
  try { return JSON.parse(val); } catch { return []; }
}

function formatRecipe(r) {
  return {
    ...r,
    ingredients: parseJsonField(r.ingredients),
    steps: parseJsonField(r.steps),
    tags: parseJsonField(r.tags),
    keywords: parseJsonField(r.keywords),
    tools: parseJsonField(r.tools),
  };
}

function calculateRelevance(recipe, query, expandedTerms = []) {
  const q = query.toLowerCase();
  let score = 0;

  // Title scoring
  const title = (recipe.title || '').toLowerCase();
  if (title === q) score += 100;
  else if (title.startsWith(q)) score += 70;
  else if (title.includes(q)) score += 50;

  // Category scoring
  const category = (recipe.category || '').toLowerCase();
  if (category === q || category.includes(q)) score += 30;

  // Tags scoring
  const tags = parseJsonField(recipe.tags);
  for (const tag of tags) {
    if (tag.toLowerCase().includes(q)) { score += 20; break; }
  }

  // Keywords scoring
  const keywords = parseJsonField(recipe.keywords);
  for (const kw of keywords) {
    if (kw.toLowerCase().includes(q)) { score += 15; break; }
  }

  // Ingredients scoring
  const ingredients = parseJsonField(recipe.ingredients);
  for (const ing of ingredients) {
    if (ing.toLowerCase().includes(q)) { score += 25; break; }
  }

  // Expanded term scoring
  expandedTerms.forEach((term, index) => {
    const t = term.toLowerCase();
    const weight = Math.max(20 - (index * 2), 5); // 20, 18, 16, 14, 12
    if (title.includes(t) || category.includes(t)) {
      score += weight;
    } else {
      let matched = false;
      for (const tag of tags) { if (tag.toLowerCase().includes(t)) { matched = true; break; } }
      if (!matched) {
         for (const kw of keywords) { if (kw.toLowerCase().includes(t)) { matched = true; break; } }
      }
      if (!matched) {
         for (const ing of ingredients) { if (ing.toLowerCase().includes(t)) { matched = true; break; } }
      }
      if (matched) score += Math.floor(weight / 2);
    }
  });

  // Verified bonus
  if (recipe.isVerified) score += 25;

  // Popularity micro-bonus
  score += Math.min((recipe.views || 0) / 100, 5);
  score += Math.min((recipe.likes || 0) / 50, 5);

  return score;
}

// ─── Search endpoint (relevance-scored) ───────────────────
app.get('/api/recipes/search', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const category = req.query.category;

    if (!q && !category) {
      return res.json([]);
    }

    const where = {
      AND: [
        { status: 'verified' },
        { sourceType: 'internal' }
      ]
    };

    if (category) {
      where.AND.push({ category });
    }

    if (q) {
      where.AND.push({
        OR: [
          { title: { contains: q } },
          { category: { contains: q } },
          { tags: { contains: q } },
          { keywords: { contains: q } },
          { ingredients: { contains: q } },
          { shortDescription: { contains: q } },
        ]
      });
    }

    const recipes = await prisma.recipe.findMany({ where, take: 100 });

    // Score and sort by relevance
    const scored = recipes
      .map(r => ({ ...r, _score: q ? calculateRelevance(r, q) : 0 }))
      .filter(r => !q || r._score > 0)
      .sort((a, b) => b._score - a._score);

    res.json(scored.map(r => {
      const { _score, ...recipe } = r;
      return formatRecipe(recipe);
    }));
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Search failed' });
  }
});

// ─── Saved recipes (auth required) ───────────────────────
app.get('/api/recipes/saved', async (req, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const actions = await prisma.userAction.findMany({
      where: { userId: req.userId, type: 'bookmark' },
      select: { recipeId: true },
    });
    const savedIds = actions.map(a => a.recipeId);
    const recipes = await prisma.recipe.findMany({
      where: { id: { in: savedIds }, status: 'verified', sourceType: 'internal' },
    });
    res.json(recipes.map(formatRecipe));
  } catch (error) {
    console.error('Saved recipes error:', error);
    res.status(500).json({ error: 'Failed to fetch saved recipes' });
  }
});

// ─── Popular recipes ──────────────────────────────────────
app.get('/api/recipes/popular', async (req, res) => {
  try {
    const recipes = await prisma.recipe.findMany({
      where: { status: 'verified', sourceType: 'internal' },
      orderBy: [
        { likes: 'desc' },
        { bookmarks: 'desc' },
        { views: 'desc' },
        { createdAt: 'desc' }
      ],
      take: 50,
    });
    res.json(recipes.map(formatRecipe));
  } catch (error) {
    console.error('Popular error:', error);
    res.status(500).json({ error: 'Failed to fetch popular recipes' });
  }
});

// ─── Latest recipes ───────────────────────────────────────
app.get('/api/recipes/latest', async (req, res) => {
  try {
    const recipes = await prisma.recipe.findMany({
      where: { status: 'verified', sourceType: 'internal' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json(recipes.map(formatRecipe));
  } catch (error) {
    console.error('Latest error:', error);
    res.status(500).json({ error: 'Failed to fetch latest recipes' });
  }
});

// ─── Recipes by category ─────────────────────────────────
app.get('/api/recipes/category/:category', async (req, res) => {
  try {
    const recipes = await prisma.recipe.findMany({
      where: {
        category: req.params.category,
        status: 'verified',
        sourceType: 'internal',
      },
      orderBy: [{ isVerified: 'desc' }, { likes: 'desc' }],
      take: 50,
    });
    res.json(recipes.map(formatRecipe));
  } catch (error) {
    console.error('Category error:', error);
    res.status(500).json({ error: 'Failed to fetch by category' });
  }
});

// ─── Get by slug ──────────────────────────────────────────
app.get('/api/recipes/slug/:slug', async (req, res) => {
  try {
    const recipe = await prisma.recipe.findUnique({
      where: { slug: req.params.slug },
    });
    if (!recipe || recipe.status !== 'verified' || recipe.sourceType !== 'internal') {
      return res.status(404).json({ error: 'Recipe not found' });
    }
    res.json(formatRecipe(recipe));
  } catch (error) {
    console.error('Slug error:', error);
    res.status(500).json({ error: 'Failed to fetch recipe' });
  }
});

// ─── Get by ID ────────────────────────────────────────────
app.get('/api/recipes/:id', async (req, res) => {
  try {
    const recipe = await prisma.recipe.findUnique({
      where: { id: req.params.id },
    });
    if (!recipe || recipe.status !== 'verified' || recipe.sourceType !== 'internal') {
      return res.status(404).json({ error: 'Recipe not found' });
    }
    res.json(formatRecipe(recipe));
  } catch (error) {
    console.error('Get recipe error:', error);
    res.status(500).json({ error: 'Failed to fetch recipe' });
  }
});

// ─── Toggle like (auth required) ──────────────────────────
app.post('/api/recipes/:id/like', async (req, res) => {
  if (!req.userId) {
    return res.status(401).json({ needsAuth: true, message: 'Masuk dulu buat kasih suka resep ini.' });
  }
  try {
    const { action } = req.body; // 'like' or 'unlike'
    const recipeId = req.params.id;

    if (action === 'unlike') {
      await prisma.userAction.deleteMany({
        where: { userId: req.userId, recipeId, type: 'like' },
      });
      await prisma.recipe.update({
        where: { id: recipeId },
        data: { likes: { decrement: 1 } },
      });
    } else {
      await prisma.userAction.create({
        data: { userId: req.userId, recipeId, type: 'like' },
      }).catch(() => {}); // Ignore if already exists
      await prisma.recipe.update({
        where: { id: recipeId },
        data: { likes: { increment: 1 } },
      });
    }

    const recipe = await prisma.recipe.findUnique({ where: { id: recipeId } });
    res.json({ likes: recipe?.likes || 0 });
  } catch (error) {
    console.error('Like error:', error);
    res.status(500).json({ error: 'Failed to toggle like' });
  }
});

// ─── Toggle bookmark (auth required) ─────────────────────
app.post('/api/recipes/:id/bookmark', async (req, res) => {
  if (!req.userId) {
    return res.status(401).json({ needsAuth: true, message: 'Masuk dulu buat nyimpen resep ini.' });
  }
  try {
    const { action } = req.body; // 'bookmark' or 'unbookmark'
    const recipeId = req.params.id;

    if (action === 'unbookmark') {
      await prisma.userAction.deleteMany({
        where: { userId: req.userId, recipeId, type: 'bookmark' },
      });
      await prisma.recipe.update({
        where: { id: recipeId },
        data: { bookmarks: { decrement: 1 } },
      });
    } else {
      await prisma.userAction.create({
        data: { userId: req.userId, recipeId, type: 'bookmark' },
      }).catch(() => {});
      await prisma.recipe.update({
        where: { id: recipeId },
        data: { bookmarks: { increment: 1 } },
      });
    }

    const recipe = await prisma.recipe.findUnique({ where: { id: recipeId } });
    res.json({ bookmarks: recipe?.bookmarks || 0 });
  } catch (error) {
    console.error('Bookmark error:', error);
    res.status(500).json({ error: 'Failed to toggle bookmark' });
  }
});

// ─── Increment view ───────────────────────────────────────
app.post('/api/recipes/:id/view', async (req, res) => {
  try {
    const recipe = await prisma.recipe.update({
      where: { id: req.params.id },
      data: { views: { increment: 1 } },
    });
    res.json({ views: recipe.views });
  } catch (error) {
    console.error('View error:', error);
    res.status(500).json({ error: 'Failed to increment view' });
  }
});

// ─── Admin Protected Routes ─────────────────────────────────
app.use('/api/admin', requireAdmin);

// ─── Admin: List recipes pending review ───────────────────
app.get('/api/admin/recipes/review', async (req, res) => {
  try {
    const status = req.query.status;
    
    let whereClause = {};
    if (status) {
      whereClause = { status: String(status) };
    } else {
      whereClause = { status: { in: ['scraped', 'cached_unverified'] } };
    }

    const recipes = await prisma.recipe.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json(recipes.map(formatRecipe));
  } catch (error) {
    console.error('Admin reviews error:', error);
    res.status(500).json({ error: 'Failed to list reviews' });
  }
});

// ─── Admin: Get review stats ──────────────────────────────
app.get('/api/admin/stats', async (req, res) => {
  try {
    const [total, verified, pending, rejected] = await Promise.all([
      prisma.recipe.count(),
      prisma.recipe.count({ where: { status: 'verified' } }),
      prisma.recipe.count({ where: { status: { in: ['scraped', 'cached_unverified'] } } }),
      prisma.recipe.count({ where: { status: 'rejected' } }),
    ]);
    res.json({ total, verified, pending, rejected });
  } catch (error) {
    console.error('Admin stats error:', error);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

// ─── Admin: Get recipe detail ─────────────────────────────
app.get('/api/admin/recipes/:id', async (req, res) => {
  try {
    const recipe = await prisma.recipe.findUnique({
      where: { id: req.params.id },
    });
    if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
    res.json(formatRecipe(recipe));
  } catch (error) {
    console.error('Admin get recipe error:', error);
    res.status(500).json({ error: 'Failed to fetch recipe' });
  }
});

// ─── Admin: Approve a recipe ──────────────────────────────
app.post('/api/admin/recipes/:id/approve', async (req, res) => {
  try {
    const recipe = await prisma.recipe.update({
      where: { id: req.params.id },
      data: {
        status: 'verified',
        isVerified: true,
        reviewStatus: 'approved',
        reviewNotes: req.body.notes || null,
        reviewedAt: new Date(),
      },
    });
    res.json(formatRecipe(recipe));
  } catch (error) {
    console.error('Approve error:', error);
    res.status(500).json({ error: 'Failed to approve recipe' });
  }
});

// ─── Admin: Reject a recipe ──────────────────────────────
app.post('/api/admin/recipes/:id/reject', async (req, res) => {
  try {
    const recipe = await prisma.recipe.update({
      where: { id: req.params.id },
      data: {
        status: 'rejected',
        isVerified: false,
        reviewStatus: 'rejected',
        reviewNotes: req.body.notes || req.body.reason || null,
        reviewedAt: new Date(),
      },
    });
    res.json(formatRecipe(recipe));
  } catch (error) {
    console.error('Reject error:', error);
    res.status(500).json({ error: 'Failed to reject recipe' });
  }
});

// ─── Admin: Edit a recipe ─────────────────────────────────
app.put('/api/admin/recipes/:id', async (req, res) => {
  try {
    const data = req.body;
    const updateData = {};
    // Only update fields that were provided
    const directFields = ['title', 'image', 'category', 'shortDescription', 'fullDescription',
      'tips', 'alternativeIngredients', 'cookingTime', 'difficulty', 'servings',
      'caloriesEstimate', 'status', 'sourceType', 'sourceName', 'sourceUrl'];
    for (const f of directFields) {
      if (data[f] !== undefined) updateData[f] = data[f];
    }
    // JSON fields need serialization
    const jsonFields = ['ingredients', 'steps', 'tags', 'keywords', 'tools'];
    for (const f of jsonFields) {
      if (data[f] !== undefined) updateData[f] = JSON.stringify(data[f]);
    }
    if (data.isVerified !== undefined) updateData.isVerified = Boolean(data.isVerified);
    // Mark as reviewed
    updateData.reviewStatus = 'needs_edit';
    updateData.reviewNotes = data.reviewNotes || 'Edited by admin';
    updateData.reviewedAt = new Date();

    const recipe = await prisma.recipe.update({
      where: { id: req.params.id },
      data: updateData,
    });
    res.json(formatRecipe(recipe));
  } catch (error) {
    console.error('Edit error:', error);
    res.status(500).json({ error: 'Failed to edit recipe' });
  }
});

// ─── Admin: Delete a recipe ──────────────────────────────
app.delete('/api/admin/recipes/:id', async (req, res) => {
  try {
    await prisma.recipe.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    console.error('Delete error:', error);
    res.status(500).json({ error: 'Failed to delete recipe' });
  }
});

// ─── Legacy endpoint (backward compat) ────────────────────
app.get('/api/recipes', async (req, res) => {
  try {
    const { query } = req.query;
    if (query) {
      // Redirect to search
      const recipes = await prisma.recipe.findMany({
        where: {
          status: 'verified',
          sourceType: 'internal',
          OR: [
            { title: { contains: query } },
            { tags: { contains: query } },
            { ingredients: { contains: query } },
          ]
        },
        take: 100,
      });
      return res.json(recipes.map(formatRecipe));
    }
    const recipes = await prisma.recipe.findMany({
      where: { status: 'verified', sourceType: 'internal' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json(recipes.map(formatRecipe));
  } catch (error) {
    console.error('Legacy fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch recipes' });
  }
});

// ─── API Fallback ─────────────────────────────────────────
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
});

// ─── SPA fallback ─────────────────────────────────────────
app.use((req, res) => {
  // Return 404 for missing static assets instead of serving index.html
  if (req.path.startsWith('/assets/') || req.path === '/favicon.svg' || req.path === '/site.webmanifest') {
    return res.status(404).send('Not Found');
  }

  res.sendFile(path.join(distPath, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Rasaji API running on port ${PORT}`);
});

