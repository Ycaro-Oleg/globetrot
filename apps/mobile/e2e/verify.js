// Runs inside Maestro: opens the confirmation link the API sent to ADDRESS (read from Mailpit).
/* global http, json, MAIL, ADDRESS */
var link = null;
for (var attempt = 0; attempt < 200 && !link; attempt++) {
  var found = json(
    http.get(MAIL + '/api/v1/search?query=' + encodeURIComponent('to:' + ADDRESS)).body,
  );
  if (found.messages && found.messages.length > 0) {
    var message = json(http.get(MAIL + '/api/v1/message/' + found.messages[0].ID).body);
    var links = message.Text.match(/https?:\/\/[^\s"'<>]+/g) || [];
    for (var i = 0; i < links.length; i++) if (/verify|token/.test(links[i])) link = links[i];
  }
}
if (!link) throw new Error('No confirmation email arrived for ' + ADDRESS);
http.get(link);
