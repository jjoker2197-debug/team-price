// What a piece of news says. Used by the app and, when the app is closed, by sw.js for the phone's notifications.
// [sentence, screen to open]. {name}, {shop}, {pay}, {price} and {thing} are filled in; pay and total are amounts of money.
self.TP_NEWS = {
  joined: ["{name} joined your team. You are {people} now."], goal: ["Your team is big enough: {qty} wanted. More shops may offer now."], offer: ["{shop} made an offer."],
  cheaper: ["The price fell. You would pay {pay} now."], want: ["Your wish price is reached: {pay}."], ends_soon: ["Less than 2 hours left. Bring one more person?"],
  decide: ["The best offer is ready. Say yes or no within 24 hours."], answer_soon: ["Your answer is missing. Less than 4 hours left."], booked: ["Booked. You pay {pay}. Your code is in the app."],
  left_out: ["You were not booked: the price went over what you agreed to."], failed: ["No deal this time. Start it again with one tap."], cancelled: ["The team was ended."],
  rate: ["How was it? Rate the shop."], marked_missed: ["The shop says you did not come."], again: ["Time to buy it again?"], watch: ["A new team near you wants this."], you_lead: ["The starter left. You lead this team now."],
  message: ["{name} wrote in the team."], shop_new_team: ["Neighbours want this. Make an offer."], outbid: ["Another shop is cheaper now. Can you go lower?"], shop_chosen: ["Your offer is the best. The team decides now."],
  shop_not_chosen: ["The team chose another offer."], shop_won: ["You won. Buyers: {people}, {total} in all. See your customers."], shop_ended: ["The team ended without a deal."], customer_cancelled: ["{name} cancelled their order."], reviewed: ["A buyer rated you with {stars} stars."],
};
