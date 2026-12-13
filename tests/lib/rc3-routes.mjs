// RC3-B：解纏改為額外挑戰後，「不解纏也能過關」的驗證路線（tests/route-search.mjs 找到；引擎與瀏覽器都要能通關）
// 3-4：--no-untangle 從頭搜尋；3-5：RC2 報告的「前兩回合先撿走兩個塑膠袋」案例（--prefix）之後繼續搜尋（全程沒有解纏）
export const RC3_NO_UNTANGLE = {
  "3-4": [["forward", "turnLeft", "backward", "backward", "pickup"], ["backward", "pickup", "forward", "forward", "turnLeft"], ["backward", "backward", "pickup", "backward", "pickup"], ["backward", "backward", "turnLeft", "turnLeft", "unload"], ["turnLeft", "forward", "forward", "turnLeft", "pickup"], ["forward", "pickup", "backward", "turnLeft", "forward"], ["forward", "turnLeft", "unload"]],
  "3-5": [["forward", "pickup", "turnLeft", "backward", "turnRight", "forward", "pickup", "forward"], ["turnLeft", "forward", "turnLeft", "pickup", "turnRight", "forward", "forward", "pickup"], ["backward", "turnLeft", "backward", "backward"], ["turnLeft", "forward", "forward", "turnLeft", "unload"], ["backward", "pickup", "backward", "turnRight", "pickup"], ["turnLeft", "forward", "forward", "unload"], ["backward", "turnLeft", "forward", "turnLeft", "pickup"], ["turnLeft", "forward", "forward", "turnLeft", "unload"]],
};
