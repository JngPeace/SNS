import { createClient } from '@supabase/supabase-js';

// Supabase Configuration
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
let supabase = null;

// Only initialize if properly configured
if (supabaseUrl && supabaseUrl !== '여기에_URL을_입력하세요' && supabaseKey) {
  supabase = createClient(supabaseUrl, supabaseKey);
}

document.addEventListener('DOMContentLoaded', () => {
  // --- State ---
  let comments = [];
  // Load liked comments from localStorage to persist UI state locally
  let likedIds = JSON.parse(localStorage.getItem('likedComments') || '[]');

  // --- DOM Elements ---
  const themeToggle = document.getElementById('theme-toggle');
  const commentCountEl = document.getElementById('comment-count');
  const commentForm = document.getElementById('comment-form');
  const authorInput = document.getElementById('comment-author');
  const contentInput = document.getElementById('comment-content');
  const charCountEl = document.getElementById('char-count');
  const commentList = document.getElementById('comment-list');
  const emptyState = document.getElementById('empty-state');

  // --- Initializer ---
  async function init() {
    loadTheme();
    await fetchComments();
    setupEventListeners();
  }

  // --- Theme Management ---
  function loadTheme() {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  }

  function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
  }

  // --- Helper Functions ---
  function escapeHTML(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function getAvatarLetter(name) {
    if (!name) return '익';
    return name.trim().charAt(0);
  }

  function timeAgo(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (diff < 10000) return '방금 전';
    if (minutes < 60) return `${minutes}분 전`;
    if (hours < 24) return `${hours}시간 전`;
    if (days < 30) return `${days}일 전`;
    
    const date = new Date(timestamp);
    return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
  }

  function saveLikedIds() {
    localStorage.setItem('likedComments', JSON.stringify(likedIds));
  }

  // --- Supabase Data Logic ---
  async function fetchComments() {
    if (!supabase) {
      console.warn('Supabase is not configured yet. Please update .env file.');
      renderComments(); // Render empty state
      return;
    }
    
    try {
      const { data, error } = await supabase
        .from('comments')
        .select('*')
        .order('created_at', { ascending: false });
        
      if (error) throw error;
      
      const parents = [];
      const repliesMap = {};
      
      // Organize flat DB data into nested parent/child structure
      data.forEach(item => {
        const comment = {
          id: item.id,
          author: item.author,
          content: item.content,
          timestamp: new Date(item.created_at).getTime(),
          likes: item.likes || 0,
          replies: []
        };
        
        if (item.parent_id) {
          if (!repliesMap[item.parent_id]) repliesMap[item.parent_id] = [];
          repliesMap[item.parent_id].push(comment);
        } else {
          parents.push(comment);
        }
      });
      
      parents.forEach(p => {
        if (repliesMap[p.id]) {
          // Sort replies from oldest to newest
          p.replies = repliesMap[p.id].sort((a, b) => a.timestamp - b.timestamp);
        }
      });
      
      comments = parents;
      renderComments();
    } catch (error) {
      console.error('Error fetching comments:', error);
      alert('댓글 데이터를 불러오는 중 오류가 발생했습니다. DB 연동을 확인해주세요.');
    }
  }

  // --- Render logic ---
  function updateCount() {
    let totalCount = comments.length;
    comments.forEach(comment => {
      if (comment.replies) {
        totalCount += comment.replies.length;
      }
    });
    commentCountEl.textContent = totalCount;
  }

  function renderComments() {
    const existingCards = commentList.querySelectorAll('.comment-card');
    existingCards.forEach(card => card.remove());

    updateCount();

    if (comments.length === 0) {
      emptyState.style.display = 'flex';
      return;
    }

    emptyState.style.display = 'none';

    comments.forEach(comment => {
      const card = createCommentCardElement(comment);
      commentList.appendChild(card);
    });
  }

  function createCommentCardElement(comment) {
    const card = document.createElement('div');
    card.className = 'comment-card';
    card.dataset.id = comment.id;

    const isLiked = likedIds.includes(comment.id);
    const likedClass = isLiked ? 'liked' : '';
    const avatarLetter = escapeHTML(getAvatarLetter(comment.author));

    card.innerHTML = `
      <div class="comment-header">
        <div class="comment-meta">
          <div class="comment-avatar">${avatarLetter}</div>
          <div class="comment-info">
            <span class="comment-author-name">${escapeHTML(comment.author)}</span>
            <span class="comment-time" data-timestamp="${comment.timestamp}">${timeAgo(comment.timestamp)}</span>
          </div>
        </div>
      </div>
      <div class="comment-body">${escapeHTML(comment.content)}</div>
      <div class="comment-footer">
        <div class="footer-left">
          <button class="like-btn ${likedClass}" data-action="like" data-id="${comment.id}">
            <i class="${isLiked ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
            <span class="like-count">${comment.likes || 0}</span>
          </button>
          <button class="reply-toggle-btn" data-action="toggle-reply-box" data-id="${comment.id}">
            <i class="fa-regular fa-comment"></i> 답글
          </button>
        </div>
      </div>
      <!-- Replies Section Container -->
      <div class="replies-container" id="replies-container-${comment.id}"></div>
    `;

    // Render existing replies
    const repliesContainer = card.querySelector(`#replies-container-${comment.id}`);
    if (comment.replies && comment.replies.length > 0) {
      comment.replies.forEach(reply => {
        const replyEl = createReplyCardElement(reply, comment.id);
        repliesContainer.appendChild(replyEl);
      });
    }

    return card;
  }

  function createReplyCardElement(reply, parentId) {
    const replyCard = document.createElement('div');
    replyCard.className = 'reply-card';
    replyCard.dataset.id = reply.id;
    replyCard.dataset.parentId = parentId;

    const avatarLetter = escapeHTML(getAvatarLetter(reply.author));

    replyCard.innerHTML = `
      <div class="comment-header">
        <div class="comment-meta">
          <div class="comment-avatar" style="width: 28px; height: 28px; font-size: 0.8rem; background: linear-gradient(135deg, #10b981 0%, #3b82f6 100%)">${avatarLetter}</div>
          <div class="comment-info">
            <span class="comment-author-name" style="font-size: 0.85rem;">${escapeHTML(reply.author)}</span>
            <span class="comment-time" data-timestamp="${reply.timestamp}">${timeAgo(reply.timestamp)}</span>
          </div>
        </div>
      </div>
      <div class="comment-body" style="font-size: 0.88rem; color: var(--text-main);">${escapeHTML(reply.content)}</div>
    `;

    return replyCard;
  }

  // --- DOM Manipulation Actions ---
  async function handleCommentSubmit(e) {
    e.preventDefault();
    if (!supabase) {
      alert('.env 파일에 Supabase 환경변수를 설정해주세요.');
      return;
    }

    const author = authorInput.value.trim();
    const content = contentInput.value.trim();

    if (!author || !content) return;
    
    // Disable form while saving
    const submitBtn = commentForm.querySelector('.submit-btn');
    submitBtn.disabled = true;

    try {
      const { data, error } = await supabase
        .from('comments')
        .insert([{ author, content }])
        .select();

      if (error) throw error;

      // Clear inputs
      authorInput.value = '';
      contentInput.value = '';
      charCountEl.textContent = '0';
      
      // Refetch and render
      await fetchComments();
      
      // Highlight newly added comment
      if (data && data.length > 0) {
        const newCard = commentList.querySelector(`[data-id="${data[0].id}"]`);
        if (newCard) {
          newCard.classList.add('newly-added');
          setTimeout(() => {
            newCard.classList.remove('newly-added');
          }, 2000);
          newCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    } catch (error) {
      console.error('Error adding comment:', error);
      alert('댓글 등록에 실패했습니다.');
    } finally {
      submitBtn.disabled = false;
    }
  }

  // --- Likes Flow ---
  async function handleLike(btn, id) {
    if (!supabase) {
      alert('.env 파일에 Supabase 환경변수를 설정해주세요.');
      return;
    }

    // Find in parent comments or replies
    let comment = comments.find(c => c.id === id);
    if (!comment) {
      comments.forEach(c => {
        const reply = c.replies.find(r => r.id === id);
        if (reply) comment = reply;
      });
    }
    
    if (!comment) return;

    const likeCountSpan = btn.querySelector('.like-count');
    const heartIcon = btn.querySelector('i');
    
    const index = likedIds.indexOf(id);
    const isLiking = index === -1;
    
    // Optimistic UI update
    if (isLiking) {
      likedIds.push(id);
      comment.likes = (comment.likes || 0) + 1;
      btn.classList.add('liked');
      heartIcon.className = 'fa-solid fa-heart';
    } else {
      likedIds.splice(index, 1);
      comment.likes = Math.max(0, (comment.likes || 1) - 1);
      btn.classList.remove('liked');
      heartIcon.className = 'fa-regular fa-heart';
    }
    
    likeCountSpan.textContent = comment.likes;
    saveLikedIds();

    try {
      // Sync with DB
      const { error } = await supabase
        .from('comments')
        .update({ likes: comment.likes })
        .eq('id', id);
        
      if (error) {
        throw error;
      }
    } catch (error) {
      console.error('Error updating likes:', error);
      // Revert optimistic update on error
      if (isLiking) {
        likedIds.splice(likedIds.indexOf(id), 1);
        comment.likes = Math.max(0, comment.likes - 1);
        btn.classList.remove('liked');
        heartIcon.className = 'fa-regular fa-heart';
      } else {
        likedIds.push(id);
        comment.likes = comment.likes + 1;
        btn.classList.add('liked');
        heartIcon.className = 'fa-solid fa-heart';
      }
      likeCountSpan.textContent = comment.likes;
      saveLikedIds();
    }
  }

  // --- Replies Flow ---
  function handleToggleReplyBox(btn, commentId) {
    if (!supabase) {
      alert('.env 파일에 Supabase 환경변수를 설정해주세요.');
      return;
    }

    const container = document.getElementById(`replies-container-${commentId}`);
    if (!container) return;

    const existingForm = container.querySelector('.reply-write-box');
    if (existingForm) {
      existingForm.remove();
      return;
    }

    const replyForm = document.createElement('div');
    replyForm.className = 'reply-write-box';
    replyForm.innerHTML = `
      <div style="margin-bottom: 0.5rem;">
        <input type="text" class="reply-author-input" placeholder="답글 닉네임" required style="width: 100%;" maxlength="15">
      </div>
      <textarea class="reply-content-input" placeholder="답글 내용을 적어주세요..." required maxlength="300"></textarea>
      <div class="reply-write-actions">
        <button class="btn btn-secondary cancel-reply-btn">취소</button>
        <button class="btn btn-primary submit-reply-btn">답글 등록</button>
      </div>
    `;

    const cancelBtn = replyForm.querySelector('.cancel-reply-btn');
    const submitBtn = replyForm.querySelector('.submit-reply-btn');
    const rAuthor = replyForm.querySelector('.reply-author-input');
    const rContent = replyForm.querySelector('.reply-content-input');

    cancelBtn.addEventListener('click', () => replyForm.remove());
    submitBtn.addEventListener('click', () => {
      const author = rAuthor.value.trim();
      const content = rContent.value.trim();

      if (!author || !content) {
        alert('모든 항목을 입력해주세요.');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = '등록 중...';
      
      submitReply(commentId, author, content).then((success) => {
        if (success) replyForm.remove();
        else {
          submitBtn.disabled = false;
          submitBtn.textContent = '답글 등록';
        }
      });
    });

    container.insertBefore(replyForm, container.firstChild);
    rAuthor.focus();
  }

  async function submitReply(parentId, author, content) {
    try {
      const { error } = await supabase
        .from('comments')
        .insert([{ author, content, parent_id: parentId }]);

      if (error) throw error;
      
      await fetchComments();
      return true;
    } catch (error) {
      console.error('Error adding reply:', error);
      alert('답글 등록에 실패했습니다.');
      return false;
    }
  }

  // --- Event Listeners Setup ---
  function setupEventListeners() {
    themeToggle.addEventListener('click', toggleTheme);
    commentForm.addEventListener('submit', handleCommentSubmit);

    contentInput.addEventListener('input', () => {
      charCountEl.textContent = contentInput.value.length;
    });

    commentList.addEventListener('click', (e) => {
      const target = e.target;

      const likeBtn = target.closest('.like-btn');
      if (likeBtn && likeBtn.dataset.action === 'like') {
        const id = likeBtn.dataset.id;
        handleLike(likeBtn, id);
        return;
      }

      const replyToggleBtn = target.closest('.reply-toggle-btn');
      if (replyToggleBtn && replyToggleBtn.dataset.action === 'toggle-reply-box') {
        const id = replyToggleBtn.dataset.id;
        handleToggleReplyBox(replyToggleBtn, id);
        return;
      }
    });

    // Update times every minute dynamically
    setInterval(() => {
      const timeElements = document.querySelectorAll('.comment-time');
      timeElements.forEach(el => {
        const timestamp = parseInt(el.getAttribute('data-timestamp'));
        if (timestamp) {
          el.textContent = timeAgo(timestamp);
        }
      });
    }, 60000);
  }

  // Run initial loading
  init();
});
