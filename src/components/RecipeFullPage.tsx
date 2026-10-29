/* eslint-disable react-hooks/set-state-in-effect, react-hooks/purity */
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import type { Recipe } from '../types';
import { getRecipeImage } from '../utils/imageUtils';
import { useAuth } from '../contexts/AuthContext';
import { toggleLike as apiToggleLike, toggleBookmark as apiToggleBookmark } from '../services/recipeApi';
import { AuthModal } from './AuthModal';
import './RecipeFullPage.css';

export function RecipeFullPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const auth = useAuth();
  
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  // Auth / Actions state
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register'>('login');

  const [guestLikes] = useState<string[]>(() => {
    const saved = localStorage.getItem('rasaji_likes');
    return saved ? JSON.parse(saved) : [];
  });
  const [guestBookmarks] = useState<string[]>(() => {
    const saved = localStorage.getItem('rasaji_bookmarks');
    return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => { localStorage.setItem('rasaji_likes', JSON.stringify(guestLikes)); }, [guestLikes]);
  useEffect(() => { localStorage.setItem('rasaji_bookmarks', JSON.stringify(guestBookmarks)); }, [guestBookmarks]);

  useEffect(() => {
    const fetchRecipe = async () => {
      try {
        const res = await fetch(`/api/recipes/slug/${slug}`);
        if (!res.ok) {
           const fallbackRes = await fetch(`/api/recipes/${slug}`);
           if (!fallbackRes.ok) throw new Error('Recipe not found');
           const data = await fallbackRes.json();
           setRecipe(data);
        } else {
           const data = await res.json();
           setRecipe(data);
        }
      } catch {
        setError('Resep tidak ditemukan.');
      } finally {
        setIsLoading(false);
      }
    };
    fetchRecipe();

  }, [slug]);

  if (isLoading) return <div className="page-loading">Memuat resep...</div>;
  if (error || !recipe) return <div className="page-error"><p>{error}</p><button className="back-nav-btn" onClick={() => navigate('/')}>Kembali ke Beranda</button></div>;

  const steps = recipe.steps?.length ? recipe.steps : [];

  const isLiked = auth.isLoggedIn ? auth.hasLiked(recipe.id) : guestLikes.includes(recipe.id);
  const isBookmarked = auth.isLoggedIn ? auth.hasBookmarked(recipe.id) : guestBookmarks.includes(recipe.id);

  const handleToggleLike = () => {
    if (!auth.isLoggedIn) {
      setAuthModalTab('login');
      setShowAuthModal(true);
      return;
    }
    const currentlyLiked = isLiked;
    auth.updateAction(recipe.id, 'like', !currentlyLiked);
    apiToggleLike(recipe.id, currentlyLiked ? 'unlike' : 'like').catch(() => {
        auth.updateAction(recipe.id, 'like', currentlyLiked);
      });
  };

  const handleToggleBookmark = () => {
    if (!auth.isLoggedIn) {
      setAuthModalTab('login');
      setShowAuthModal(true);
      return;
    }
    const currentlyBookmarked = isBookmarked;
    auth.updateAction(recipe.id, 'bookmark', !currentlyBookmarked);
    apiToggleBookmark(recipe.id, currentlyBookmarked ? 'unbookmark' : 'bookmark').catch(() => {
        auth.updateAction(recipe.id, 'bookmark', currentlyBookmarked);
      });
  };

  // Merge tags and keywords for display, capitalize naturally, add exactly one # prefix, and limit to 3–5 chips
  const allTags = Array.from(
    new Set(
      [...(recipe.tags || []), ...(recipe.keywords || [])]
        .map(t => t.replace(/^#+/, '').replace(/@/g, '').trim())
        .filter(t => t.length > 0)
        .map(t => {
          // Capitalize naturally
          return t.split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
        })
    )
  )
    .map(clean => `#${clean}`)
    .slice(0, 5);

  return (
    <div className="recipe-full-page animate-fade-in">
      <div className="page-container">
        
        {/* Breadcrumb */}
        <nav className="breadcrumb-nav" aria-label="Breadcrumb">
          <button className="breadcrumb-btn" onClick={() => navigate('/')}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="breadcrumb-home-icon">
              <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
              <polyline points="9 22 9 12 15 12 15 22"/>
            </svg>
            Beranda
          </button>
          <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="breadcrumb-separator">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
          <span className="breadcrumb-current">{recipe.title}</span>
        </nav>

        {/* 1. Hero / Header Area */}
        <header className="hero-header-section">
          <h1 className="hero-title">{recipe.title}</h1>
          {recipe.shortDescription && <p className="hero-description">{recipe.shortDescription}</p>}
          
          {allTags.length > 0 && (
            <div className="hero-tags">
              {allTags.map((tag, i) => (
                <span key={i} className="tag-chip">{tag}</span>
              ))}
            </div>
          )}

          <div className="hero-actions">
            <button className={`action-btn like-btn ${isLiked ? 'active' : ''}`} onClick={handleToggleLike}>
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill={isLiked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
              </svg>
              Suka
            </button>
            <button className={`action-btn save-btn ${isBookmarked ? 'active' : ''}`} onClick={handleToggleBookmark}>
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill={isBookmarked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path>
              </svg>
              Simpan
            </button>
          </div>

          <div className="hero-image-wrapper mt-4">
            <img src={getRecipeImage(recipe)} alt={recipe.title} className="hero-image" />
          </div>
        </header>

        {/* Main Grid: Sidebar + Content */}
        <div className="recipe-content-grid">
          
          {/* 2. Left Sidebar: Preparation Checklist ONLY */}
          <aside className="prep-sidebar">
            <div className="prep-card">
              <h2 className="prep-title">Bahan-bahan</h2>
              <ul className="prep-list ingredients-list">
                {recipe.ingredients.map((ing, i) => (
                  <li key={i} className="prep-item">
                    <span className="prep-bullet">•</span>
                    <span className="prep-text">{ing}</span>
                  </li>
                ))}
              </ul>
            </div>

            {recipe.tools && recipe.tools.length > 0 && (
              <div className="prep-card">
                <h2 className="prep-title">Alat yang Dibutuhkan</h2>
                <ul className="prep-list tools-list">
                  {recipe.tools.map((t, i) => (
                    <li key={i} className="prep-item">
                      <span className="prep-bullet">•</span>
                      <span className="prep-text">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>

          {/* 3. Main Content: Cooking Flow */}
          <main className="cooking-main">
            <section className="steps-section">
              <h2 className="section-title">Langkah-langkah</h2>
              <div className="steps-container">
                {steps.map((step, i) => (
                  <div className="step-card" key={i}>
                    <div className="step-number">{(i + 1).toString().padStart(2, '0')}</div>
                    <div className="step-content">
                      <p>{step}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 4. After the steps: Supportive Content */}
            {(recipe.tips || recipe.alternativeIngredients || recipe.fullDescription) && (
              <section className="supportive-section">
                <h2 className="section-title">Panduan Tambahan</h2>
                <div className="support-cards-grid">
                  {recipe.tips && (
                    <div className="support-card support-tips">
                      <h3 className="support-heading">✨ Tips dari Rasaji</h3>
                      <p>{recipe.tips}</p>
                    </div>
                  )}
                  
                  {recipe.alternativeIngredients && (
                    <div className="support-card support-alt">
                      <h3 className="support-heading">💡 Alternatif Bahan</h3>
                      <p>{recipe.alternativeIngredients}</p>
                    </div>
                  )}

                  {recipe.fullDescription && (
                    <div className="support-card support-notes">
                      <h3 className="support-heading">📝 Catatan Masak</h3>
                      <p>{recipe.fullDescription}</p>
                    </div>
                  )}
                </div>
              </section>
            )}
          </main>
        </div>
      </div>

      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          initialTab={authModalTab}
        />
      )}
    </div>
  );
}
