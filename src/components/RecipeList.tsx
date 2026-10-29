import type { Recipe } from '../types';
import { RecipeCard } from './RecipeCard';
import './RecipeList.css';

interface RecipeListProps {
  recipes: Recipe[];
  onRecipeClick: (recipe: Recipe) => void;
  isLoading: boolean;
  hasSearched: boolean;
  savedRecipes: Recipe[];
  onToggleSave: (recipe: Recipe) => void;
  likedRecipes: string[];
  onToggleLike: (recipe: Recipe) => void;
  searchStatus?: 'idle' | 'searching_internal' | 'done';
}

export function RecipeList({ recipes, onRecipeClick, isLoading, hasSearched, savedRecipes, onToggleSave, likedRecipes, onToggleLike, searchStatus = 'idle' }: RecipeListProps) {
  // Stage 1: Searching internal database
  if (searchStatus === 'searching_internal') {
    return (
      <div className="search-status-block animate-fade-in">
        <div className="search-status-text">
          <span className="search-dots-icon">🔍</span>
          Lagi nyari resep<span className="animated-dots"></span>
        </div>
        <div className="skeleton-grid">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="skeleton-card glass"></div>
          ))}
        </div>
      </div>
    );
  }

  // Default loading (non-search contexts like initial load, tab switch)
  if (isLoading) {
    return (
      <div className="recipes-loading">
        <div className="skeleton-grid">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="skeleton-card glass"></div>
          ))}
        </div>
      </div>
    );
  }

  // Show the empty state after the catalogue search is complete.
  if (hasSearched && recipes.length === 0 && searchStatus === 'done') {
    return (
      <div className="no-results glass-panel animate-fade-in">
        <div className="no-results-icon">
          <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        </div>
        <h3>Belum ketemu resep yang cocok</h3>
        <p>Coba kata lain, misalnya ayam, mie, telur, atau sambal.</p>
      </div>
    );
  }

  // If not searched and no popular recipes, return null (handled by App.tsx)
  if (!hasSearched && recipes.length === 0) {
    return null; 
  }

  return (
    <div className="recipe-grid">
      {recipes.map((recipe, index) => (
        <RecipeCard 
          key={recipe.id} 
          recipe={recipe} 
          onClick={onRecipeClick}
          index={index}
          isSaved={savedRecipes.some(r => r.id === recipe.id)}
          onToggleSave={onToggleSave}
          isLiked={likedRecipes.includes(recipe.id)}
          onToggleLike={onToggleLike}
        />
      ))}
    </div>
  );
}
