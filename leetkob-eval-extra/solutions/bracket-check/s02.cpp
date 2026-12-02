#include <iostream>
#include <stack>
using namespace std;

int main() {
    int n;
    cin >> n;
    stack<char> open;
    bool ok = true;
    for (int i = 0; i < n; i++) {
        char c;
        cin >> c;
        if (c == '(' || c == '[' || c == '{') {
            open.push(c);
            continue;
        }
        char want = c == ')' ? '(' : c == ']' ? '[' : '{';
        if (open.empty() || open.top() != want) ok = false;
        else open.pop();
    }
    cout << (ok && open.empty() ? "YES" : "NO") << "\n";
    return 0;
}
