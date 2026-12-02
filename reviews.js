/**
 * reviews.js - 음식점 리뷰 불러오기 (Google Places API - New)
 * ------------------------------------------------------------
 * 카카오 로컬 API는 리뷰를 제공하지 않으므로 Google Places API를 사용합니다.
 *  1) console.cloud.google.com → API 및 서비스 → "Places API (New)" 사용 설정
 *  2) 사용자 인증 정보 → API 키 만들기 → 아래 GOOGLE_PLACES_API_KEY에 붙여넣기
 *     (키 제한: HTTP 리퍼러 또는 Android 앱으로 제한하는 것을 권장)
 * 키가 비어 있으면 리뷰 창에 안내문과 카카오맵 리뷰 링크만 표시됩니다.
 */
const GOOGLE_PLACES_API_KEY = '';

const reviewCache = new Map(); // restaurant.id → { rating, total, url, reviews }

function escapeHTML(str) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(str ?? '').replace(/[&<>"']/g, ch => map[ch]);
}

/**
 * 음식점 이름 + 좌표로 Google 장소를 찾고 리뷰(최대 5개)를 가져옵니다.
 */
async function fetchRestaurantReviews(restaurant) {
  if (reviewCache.has(restaurant.id)) return reviewCache.get(restaurant.id);

  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
      'X-Goog-FieldMask': 'places.displayName,places.rating,places.userRatingCount,places.reviews,places.googleMapsUri'
    },
    body: JSON.stringify({
      textQuery: restaurant.name,
      languageCode: 'ko',
      regionCode: 'KR',
      maxResultCount: 1,
      locationBias: {
        circle: {
          center: { latitude: restaurant.lat, longitude: restaurant.lng },
          radius: 200
        }
      }
    })
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error((errBody.error && errBody.error.message) || `HTTP ${res.status}`);
  }

  const data = await res.json();
  const place = data.places && data.places[0];
  const result = place
    ? {
        rating: place.rating ?? null,
        total: place.userRatingCount ?? 0,
        url: place.googleMapsUri || null,
        reviews: (place.reviews || []).map(r => ({
          author: r.authorAttribution?.displayName || '익명',
          photo: r.authorAttribution?.photoUri || '',
          rating: r.rating ?? 0,
          time: r.relativePublishTimeDescription || '',
          text: r.text?.text || r.originalText?.text || ''
        }))
      }
    : { rating: null, total: 0, url: null, reviews: [] };

  reviewCache.set(restaurant.id, result);
  return result;
}

function closeReviewModal() {
  const modal = document.getElementById('review-modal');
  if (modal) modal.remove();
  document.removeEventListener('keydown', onReviewModalKeydown);
}

function onReviewModalKeydown(e) {
  if (e.key === 'Escape') closeReviewModal();
}

function renderStars(rating) {
  const full = Math.round(rating);
  return Array.from({ length: 5 }, (_, i) =>
    `<i class="fa-${i < full ? 'solid' : 'regular'} fa-star"></i>`).join('');
}

/**
 * 리뷰 모달을 열고 API로 리뷰 리스트를 불러와 표시합니다.
 */
async function openReviewModal(restaurant) {
  closeReviewModal();

  const kakaoPlaceId = String(restaurant.id).replace('kakao_', '');
  const kakaoReviewUrl = `https://place.map.kakao.com/${encodeURIComponent(kakaoPlaceId)}#review`;

  const overlay = document.createElement('div');
  overlay.id = 'review-modal';
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal-content glass-card review-modal-content" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3><i class="fa-solid fa-comments"></i> ${escapeHTML(restaurant.name)} 리뷰</h3>
        <button class="btn-close-modal" title="닫기"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="modal-body review-modal-body">
        <div class="review-loading"><div class="spinner"></div><p>리뷰를 불러오는 중...</p></div>
      </div>
      <a class="review-kakao-link" href="${kakaoReviewUrl}" target="_blank" rel="noopener">
        <i class="fa-solid fa-arrow-up-right-from-square"></i> 카카오맵에서 리뷰 더 보기
      </a>
    </div>
  `;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeReviewModal(); });
  overlay.querySelector('.btn-close-modal').addEventListener('click', closeReviewModal);
  document.addEventListener('keydown', onReviewModalKeydown);
  document.body.appendChild(overlay);

  const body = overlay.querySelector('.review-modal-body');

  if (!GOOGLE_PLACES_API_KEY) {
    body.innerHTML = `
      <p class="review-empty"><i class="fa-solid fa-key"></i> 리뷰 API 키가 설정되지 않았습니다.<br>
      reviews.js의 <b>GOOGLE_PLACES_API_KEY</b>에 Google Places API 키를 입력하세요.</p>`;
    return;
  }

  try {
    const data = await fetchRestaurantReviews(restaurant);
    if (!document.body.contains(overlay)) return; // 로딩 중에 창을 닫은 경우

    if (data.reviews.length === 0) {
      body.innerHTML = `<p class="review-empty"><i class="fa-regular fa-comment"></i> 등록된 리뷰가 없습니다.</p>`;
      return;
    }

    const summary = data.rating != null
      ? `<div class="review-summary">
           <span class="review-summary-score">${data.rating.toFixed(1)}</span>
           <span class="review-stars">${renderStars(data.rating)}</span>
           <span class="review-summary-count">리뷰 ${data.total.toLocaleString()}개</span>
         </div>`
      : '';

    const items = data.reviews.map(r => `
      <li class="review-item">
        <div class="review-item-head">
          ${r.photo
            ? `<img class="review-avatar" src="${escapeHTML(r.photo)}" alt="" referrerpolicy="no-referrer">`
            : `<span class="review-avatar review-avatar-blank"><i class="fa-solid fa-user"></i></span>`}
          <div class="review-author-col">
            <span class="review-author">${escapeHTML(r.author)}</span>
            <span class="review-meta"><span class="review-stars">${renderStars(r.rating)}</span> ${escapeHTML(r.time)}</span>
          </div>
        </div>
        <p class="review-text">${escapeHTML(r.text) || '<i>(내용 없음)</i>'}</p>
      </li>`).join('');

    const googleLink = data.url
      ? ` · <a href="${escapeHTML(data.url)}" target="_blank" rel="noopener">Google 지도에서 보기</a>`
      : '';

    body.innerHTML = `${summary}<ul class="review-list">${items}</ul>
      <p class="review-source">리뷰 제공: Google${googleLink}</p>`;
  } catch (err) {
    console.error('[리뷰] 불러오기 실패:', err);
    if (!document.body.contains(overlay)) return;
    body.innerHTML = `<p class="review-empty"><i class="fa-solid fa-triangle-exclamation"></i> 리뷰를 불러오지 못했습니다.<br><small>${escapeHTML(err.message)}</small></p>`;
  }
}
