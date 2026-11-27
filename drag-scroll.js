export function enableDragScroll(screen) {
  let gesture;
  let blockClick = false;
  let cardGesture;
  // Track touch/pen as well as mouse intent; native touch scrolling stays untouched.
  screen.addEventListener('pointerdown',event=>{
    blockClick=false;
    cardGesture=event.isPrimary&&event.target.closest('.interactive-card')
      ?{id:event.pointerId,x:event.clientX,y:event.clientY}:undefined;
  },{capture:true,passive:true});
  window.addEventListener('pointermove',event=>{
    if(cardGesture?.id===event.pointerId && Math.hypot(event.clientX-cardGesture.x,event.clientY-cardGesture.y)>=4) blockClick=true;
  },{passive:true});
  const releaseCard=event=>{if(cardGesture?.id===event.pointerId) cardGesture=undefined;};
  window.addEventListener('pointerup',releaseCard);
  window.addEventListener('pointercancel',releaseCard);

  screen.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    blockClick = false;
    if (event.target.closest('.map, .sheet-grip, .time-wheel, input, select, textarea, [contenteditable]')) return;
    const row = event.target.closest('.carousel, .chips');
    const vertical = event.target.closest('.sheet-cards, .filter-scroll') || screen;
    if (!row && vertical.scrollHeight <= vertical.clientHeight) return;
    gesture = {id:event.pointerId,x:event.clientX,y:event.clientY,row,
      left:row?.scrollLeft,vertical,top:vertical.scrollTop};
  });
  window.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.axis) {
      if (Math.max(Math.abs(dx),Math.abs(dy)) < 7) return;
      gesture.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      blockClick = true;
      screen.classList.add('dragging');
      screen.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    if (gesture.axis === 'horizontal') {
      if (gesture.row) gesture.row.scrollLeft = gesture.left - dx;
    } else gesture.vertical.scrollTop = gesture.top - dy;
  }, {passive:false});
  function release(event) {
    if (gesture?.id !== event.pointerId) return;
    gesture = undefined;
    screen.classList.remove('dragging');
    if (screen.hasPointerCapture(event.pointerId)) screen.releasePointerCapture(event.pointerId);
  }
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);
  screen.addEventListener('lostpointercapture',release);
  screen.addEventListener('dragstart',event=>event.preventDefault());
  screen.addEventListener('click',event=>{
    if (!blockClick || event.detail === 0) return;
    blockClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);
}
