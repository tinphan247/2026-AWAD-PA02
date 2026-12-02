#include <cstdio>
#include <iostream>
using namespace std;

struct CharStack {
    char* data = new char[4];
    int size = 0, cap = 4;
    ~CharStack() { delete[] data; }
    void push(char c) {
        if (size == cap) {
            char* bigger = new char[cap * 2];
            for (int i = 0; i < size; i++) bigger[i] = data[i];
            delete[] data;
            data = bigger;
            cap *= 2;
        }
        data[size++] = c;
    }
    bool empty() const { return size == 0; }
    char top() const { return data[size - 1]; }
    void pop() { size--; }
};

char opener(char c) { return c == ')' ? '(' : c == ']' ? '[' : '{'; }

int main() {
    int n;
    cin >> n;
    CharStack st;
    bool ok = true;
    for (int i = 0; i < n; i++) {
        char c;
        cin >> c;
        if (c == '(' || c == '[' || c == '{') st.push(c);
        else if (st.empty() || st.top() != opener(c)) ok = false;
        else st.pop();
    }
    puts(ok && st.empty() ? "YES" : "NO");
    return 0;
}
