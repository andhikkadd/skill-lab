import { normalizeRecipe } from '../utils/recipeNormalizer';
import type { Recipe, SearchFilters, SourceType, RecipeStatus } from '../types';

const API = '/api';

// ─── Title dedup helper ───────────────────────────────────
function dedup(title: string): string {
  const t = title.trim();
  if (t.length < 6) return t;
  const mid = Math.floor(t.length / 2);
  const idx = t.indexOf(' ', mid - 3);
  if (idx > 0) {
    const a = t.substring(0, idx).trim();
    const b = t.substring(idx).trim();
    if (a === b) return a;
  }
  return t;
}

interface RawRecipe {
  id: string;
  slug?: string;
  title?: string;
  image?: string;
  category?: string;
  shortDescription?: string;
  fullDescription?: string;
  ingredients?: unknown;
  tools?: unknown;
  steps?: unknown;
  tips?: string;
  alternativeIngredients?: string;
  prepTime?: string;
  cookTime?: string;
  cookingTime?: string;
  difficulty?: string;
  servings?: string | number;
  caloriesEstimate?: number;
  tags?: unknown;
  keywords?: unknown;
  sourceType?: string;
  sourceUrl?: string;
  sourceName?: string;
  status?: string;
  isVerified?: boolean;
  likes?: number;
  bookmarks?: number;
  views?: number;
}

// ─── Normalize API response ──────────────────────────────
function normalize(raw: RawRecipe): Recipe {
  const baseRecipe: Recipe = {
    id: raw.id,
    slug: raw.slug || raw.id,
    title: dedup(raw.title || 'Tanpa Judul'),
    image: raw.image || undefined,
    category: raw.category || 'Lainnya',
    shortDescription: raw.shortDescription || undefined,
    fullDescription: raw.fullDescription || undefined,
    ingredients: Array.isArray(raw.ingredients) ? (raw.ingredients as string[]) : [],
    tools: Array.isArray(raw.tools) ? (raw.tools as string[]) : undefined,
    steps: Array.isArray(raw.steps) ? (raw.steps as string[]) : [],
    tips: raw.tips || undefined,
    alternativeIngredients: raw.alternativeIngredients || undefined,
    prepTime: raw.prepTime || undefined,
    cookTime: raw.cookTime || undefined,
    cookingTime: raw.cookingTime || raw.cookTime || raw.prepTime || undefined,
    difficulty: raw.difficulty || 'Sedang',
    servings: raw.servings || '-',
    caloriesEstimate: raw.caloriesEstimate || 0,
    tags: Array.isArray(raw.tags) ? (raw.tags as string[]) : [],
    keywords: Array.isArray(raw.keywords) ? (raw.keywords as string[]) : undefined,
    sourceType: (raw.sourceType as SourceType) || 'internal',
    sourceUrl: raw.sourceUrl || undefined,
    sourceName: raw.sourceName || undefined,
    status: (raw.status as RecipeStatus) || 'verified',
    isVerified: raw.isVerified || false,
    likes: typeof raw.likes === 'number' ? raw.likes : (
      typeof (raw as any).likesCount === 'number' ? (raw as any).likesCount : (
        (raw as any)._count && typeof (raw as any)._count.likes === 'number' ? (raw as any)._count.likes : (
          Array.isArray((raw as any).likedBy) ? (raw as any).likedBy.length : 0
        )
      )
    ),
    bookmarks: typeof raw.bookmarks === 'number' ? raw.bookmarks : (
      typeof (raw as any).bookmarksCount === 'number' ? (raw as any).bookmarksCount : (
        (raw as any)._count && typeof (raw as any)._count.bookmarks === 'number' ? (raw as any)._count.bookmarks : (
          Array.isArray((raw as any).bookmarkedBy) ? (raw as any).bookmarkedBy.length : 0
        )
      )
    ),
    views: raw.views || 0,
  };
  
  return normalizeRecipe(baseRecipe);
}

// ─── API Functions ────────────────────────────────────────

/** Relevance-scored search */
export async function searchRecipes(query: string, filters?: SearchFilters): Promise<Recipe[]> {
  const params = new URLSearchParams();
  if (query) params.append('q', query);
  if (filters?.category && filters.category !== 'Semua') {
    params.append('category', filters.category);
  }
  
  const res = await fetch(`${API}/recipes/search?${params}`);
  if (!res.ok) throw new Error('Search failed');
  const data = await res.json();
  return Array.isArray(data) ? data.map(normalize) : [];
}

/** Get popular recipes sorted by likes + views */
export async function getPopularRecipes(): Promise<Recipe[]> {
  const res = await fetch(`${API}/recipes/popular`);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = await res.json();
  return data.map(normalize);
}

/** Get latest recipes */
export async function getLatestRecipes(): Promise<Recipe[]> {
  const res = await fetch(`${API}/recipes/latest`);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = await res.json();
  return data.map(normalize);
}

/** Get recipes by category */
export async function getRecipesByCategory(category: string): Promise<Recipe[]> {
  const res = await fetch(`${API}/recipes/category/${encodeURIComponent(category)}`);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = await res.json();
  return data.map(normalize);
}

/** Get recipe by slug */
export async function getRecipeBySlug(slug: string): Promise<Recipe> {
  const res = await fetch(`${API}/recipes/slug/${encodeURIComponent(slug)}`);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = await res.json();
  return normalize(data);
}

/** Toggle like on a recipe */
export async function toggleLike(recipeId: string, action: 'like' | 'unlike'): Promise<{ likes: number }> {
  const res = await fetch(`${API}/recipes/${recipeId}/like`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ action }),
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

/** Toggle bookmark on a recipe */
export async function toggleBookmark(recipeId: string, action: 'bookmark' | 'unbookmark'): Promise<{ bookmarks: number }> {
  const res = await fetch(`${API}/recipes/${recipeId}/bookmark`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ action }),
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

/** Increment view count */
export async function incrementView(recipeId: string): Promise<void> {
  fetch(`${API}/recipes/${recipeId}/view`, { method: 'POST' }).catch(() => {});
}

// ─── Legacy compat ────────────────────────────────────────
export async function fetchRecipes(query?: string): Promise<Recipe[]> {
  if (query) return searchRecipes(query);
  return getLatestRecipes();
}

/** Get saved recipes of the user */
export async function getSavedRecipes(): Promise<Recipe[]> {
  const res = await fetch(`${API}/recipes/saved`, { credentials: 'include' });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = await res.json();
  return Array.isArray(data) ? data.map(normalize) : [];
}
