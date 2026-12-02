#include <iostream>
#include <string>
using namespace std;

class Stack {
    char* items;
    int count, capacity;
public:
    Stack() : items(new char[2]), count(0), capacity(2) {}
    ~Stack() { delete[] items; }
    void push(char c) {
        if (count == capacity) {
            char* more = new char[capacity * 2];
            for (int i = 0; i < count; i++) more[i] = items[i];
            delete[] items;
            items = more;
            capacity *= 2;
        }
        items[count++] = c;
    }
    bool empty() const { return count == 0; }
    char peek() const { return items[count - 1]; }
    void pop() { count--; }
};

int main() {
    int n;
    string line;
    cin >> n >> line;
    Stack s;
    bool ok = true;
    for (char c : line) {
        if (c == '(' || c == '[' || c == '{') s.push(c);
        else if (s.empty() || s.peek() != (c == ')' ? '(' : c == ']' ? '[' : '{')) ok = false;
        else s.pop();
    }
    cout << (ok && s.empty() ? "YES" : "NO") << "\n";
    return 0;
}
