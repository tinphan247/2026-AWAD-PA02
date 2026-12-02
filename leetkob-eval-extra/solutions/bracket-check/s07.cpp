#include <iostream>
using namespace std;

int main() {
    int n;
    cin >> n;
    int cap = 16, sz = 0;
    char* a = new char[cap];
    bool ok = true;
    for (int i = 0; i < n; i++) {
        char c;
        cin >> c;
        if (c == '(' || c == '[' || c == '{') {
            if (sz == cap) {
                char* b = new char[2 * cap];
                for (int j = 0; j < sz; j++) b[j] = a[j];
                a = b;
                cap *= 2;
            }
            a[sz++] = c;
        } else {
            char want = c == ')' ? '(' : c == ']' ? '[' : '{';
            if (sz == 0 || a[sz - 1] != want) ok = false;
            else sz--;
        }
    }
    cout << (ok && sz == 0 ? "YES" : "NO") << "\n";
    return 0;
}
